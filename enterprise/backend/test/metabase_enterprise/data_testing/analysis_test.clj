(ns ^:mb/driver-tests metabase-enterprise.data-testing.analysis-test
  "The dependency analysis of saved data tests, through the jobs: a test is reported broken when a change upstream of
  it means it can no longer run as written, and fine again when the change is undone."
  (:require
   [clojure.string :as str]
   [clojure.test :refer :all]
   [metabase-enterprise.data-testing.analysis :as data-testing.analysis]
   [metabase-enterprise.data-testing.models.card-test :as card-test]
   [metabase-enterprise.data-testing.models.test-fixture :as test-fixture]
   [metabase-enterprise.data-testing.test-util :as data-testing.test-util]
   [metabase-enterprise.dependencies.models.analysis-finding :as models.analysis-finding]
   [metabase-enterprise.dependencies.test-util :as deps.test]
   [metabase.actions.models :as actions.models]
   [metabase.lib-be.core :as lib-be]
   [metabase.lib.core :as lib]
   [metabase.lib.metadata :as lib.metadata]
   [metabase.measures.models.measure :as measure]
   [metabase.queries.models.card :as card]
   [metabase.segments.models.segment :as segment]
   [metabase.test :as mt]
   [metabase.transforms.models.transform :as transform.model]
   [toucan2.core :as t2]))

(set! *warn-on-reflection* true)

(def ^:private cleanup-models
  [:model/AnalysisFinding :model/AnalysisFindingError :model/AnalysisFindingStatus
   :model/Dependency :model/DependencyStatus])

(defn- run-jobs!
  "Run the dependency job, then the analysis job, until each has nothing left to do, with the premium features in
  force."
  []
  (deps.test/synchronously-run-dependency-job!)
  (deps.test/run-analysis-finding-job!))

(defn- finding
  "The stored finding of the entity `entity-type` `id`: its result, and its errors as their type, the start of their
  detail, and their cause. Nil when it has none."
  [entity-type id]
  (when-let [{:keys [result]} (t2/select-one :model/AnalysisFinding :entity_type entity-type :entity_id id)]
    {:result result
     :errors (into #{}
                   (map (fn [{:keys [error_type error_detail source_entity_type source_entity_id]}]
                          (cond-> {:type error_type :detail error_detail}
                            source_entity_type (assoc :cause [source_entity_type source_entity_id]))))
                   (t2/select :model/AnalysisFindingError :analyzed_entity_type entity-type :analyzed_entity_id id))}))

(defn- people-query
  "An MBQL query of the people table selecting `id`, filtered by `filters`, each a field key of people and a value
  that field must equal."
  [& {:as filters}]
  (let [mp (mt/metadata-provider)]
    (reduce (fn [query [field-key value]]
              (lib/filter query (lib/= (lib.metadata/field mp (mt/id :people field-key)) value)))
            (lib/with-fields (lib/query mp (lib.metadata/table mp (mt/id :people)))
              [(lib.metadata/field mp (mt/id :people :id))])
            filters)))

(def ^:private no-negative-ids
  {:type :empty :name "no negative ids" :sql "SELECT * FROM {{output}} WHERE id < 0"})

(defn- refusal-detail?
  "Whether `detail` is the message of a missing-input-columns refusal naming `column`."
  [column detail]
  (and (str/starts-with? detail "Test input(s) lack column(s)")
       (str/includes? detail column)))

(deftest ^:synchronized card-subject-edit-test
  (testing "a card test is reported broken when its card reads a column its inputs lack, and fine again when the card is restored"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup cleanup-models
          (mt/with-temp [:model/Card     {card-id :id card-name :name} {:dataset_query (people-query)}
                         :model/CardTest {test-id :id test-eid :entity_id} {:card_id      card-id
                                                                            :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                                            :expectations [no-negative-ids]}]
            (run-jobs!)
            (testing "control: the test as written can run"
              (is (= {:result true :errors #{}} (finding :card-test test-id))))
            (testing "a filter on a column the inputs do not declare leaves the card's result columns as they were"
              (card/update-cards! [{:id card-id :dataset_query (people-query :state "TX")}])
              (run-jobs!)
              (let [{:keys [result errors]} (finding :card-test test-id)]
                (is (false? result))
                (is (=? [{:type :test-refusal :cause [:card card-id]}] (vec errors)))
                (is (refusal-detail? "state" (:detail (first errors)))))
              (testing "and the lint report names the test, as an error, with its card as the cause"
                (let [{:keys [results entities rules]} (mt/user-http-request :crowberto :post 200 "ee/lint" {})]
                  (is (=? [{:ruleId  "test-refusal"
                            :message (str "The test can no longer run against card \"" card-name "\": ")
                            :cause   {:type "card" :id card-id}}]
                          (mapv #(update % :message subs 0 (+ 44 (count card-name)))
                                (filter #(= test-eid (:entity_id %)) results))))
                  (is (=? {:type "card-test" :id test-id} (get entities (keyword test-eid))))
                  (is (= "error" (get-in rules [:test-refusal :severity]))))))
            (testing "restoring the card clears the finding"
              (card/update-cards! [{:id card-id :dataset_query (people-query)}])
              (run-jobs!)
              (is (= {:result true :errors #{}} (finding :card-test test-id))))))))))

(deftest ^:synchronized archived-subject-test
  (testing "archiving the card of a broken card test clears its finding, and unarchiving the card reports it again"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup cleanup-models
          (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query :state "TX")}
                         :model/CardTest {test-id :id} {:card_id      card-id
                                                        :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                        :expectations [no-negative-ids]}]
            (run-jobs!)
            (testing "premise: the test is broken"
              (is (false? (:result (finding :card-test test-id)))))
            (card/update-cards! [{:id card-id :archived true}])
            (run-jobs!)
            (is (= {:result true :errors #{}} (finding :card-test test-id)))
            (card/update-cards! [{:id card-id :archived false}])
            (run-jobs!)
            (is (false? (:result (finding :card-test test-id))))))))))

(defn- check-edit-and-restore!
  "Check, through the jobs, that the saved test `test-id` of `entity-type` can run, that it is broken after `break!`,
  with an error whose detail satisfies `detail?` and whose cause is `cause`, or none, and that it can run again after
  `restore!`."
  [entity-type test-id cause detail? break! restore!]
  (run-jobs!)
  (testing "control: the test as written can run"
    (is (= {:result true :errors #{}} (finding entity-type test-id))))
  (testing "an edit of the subject breaks the test"
    (break!)
    (run-jobs!)
    (is (=? {:result false :errors [(cond-> {:type :test-refusal :detail detail?}
                                      cause (assoc :cause cause))]}
            (update (finding entity-type test-id) :errors vec)))
    (when-not cause
      (is (not-any? :cause (:errors (finding entity-type test-id))))))
  (testing "restoring the subject clears the finding"
    (restore!)
    (run-jobs!)
    (is (= {:result true :errors #{}} (finding entity-type test-id)))))

(defn- transform-source
  "The source of a query transform of [[people-query]] with `filters`."
  [& filters]
  {:type :query :query (apply people-query filters)})

(deftest ^:synchronized transform-subject-edit-test
  (mt/test-driver :postgres
    (data-testing.test-util/with-transforms-enabled #{:dependencies :transforms :transforms-testing}
      (mt/with-model-cleanup cleanup-models
        (mt/with-temp [:model/Transform     {transform-id :id} (assoc (data-testing.test-util/id-transform :people)
                                                                      :source (transform-source))
                       :model/TransformTest {test-id :id}      {:transform_id transform-id
                                                                :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                                :expectations [{:type :empty
                                                                                :name "no negative ids"
                                                                                :sql  "SELECT * FROM public.people_summary WHERE id < 0"}]}]
          (check-edit-and-restore!
           :transform-test test-id [:transform transform-id]
           #(refusal-detail? "state" %)
           #(transform.model/update-transforms! [{:id transform-id :source (transform-source :state "TX")}])
           #(transform.model/update-transforms! [{:id transform-id :source (transform-source)}])))))))

(defn- people-filter
  "The definition of a segment of the people whose `field-key` is `value`."
  [field-key value]
  (let [mp (mt/metadata-provider)]
    (lib/filter (lib/query mp (lib.metadata/table mp (mt/id :people)))
                (lib/= (lib.metadata/field mp (mt/id :people field-key)) value))))

(deftest ^:synchronized segment-subject-edit-test
  (mt/test-driver :postgres
    (mt/with-premium-features #{:dependencies :transforms-testing}
      (mt/with-model-cleanup cleanup-models
        (mt/with-temp [:model/Segment     {segment-id :id} (data-testing.test-util/from-google-segment)
                       :model/SegmentTest {test-id :id}    {:segment_id   segment-id
                                                            :inputs       (data-testing.test-util/google-segment-inputs-of-driver)
                                                            :expectations data-testing.test-util/google-segment-expectations}]
          (check-edit-and-restore!
           :segment-test test-id [:segment segment-id]
           #(refusal-detail? "state" %)
           #(segment/update-segments! [{:id segment-id :definition (people-filter :state "TX")}])
           #(segment/update-segments! [{:id segment-id :definition (people-filter :source "Google")}])))))))

(deftest ^:synchronized segment-cause-listed-test
  (testing "a broken segment test names its segment as the cause, which the breaking list, the segment's broken dependents and the lint report show"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup cleanup-models
          (mt/with-temp [:model/Segment     {segment-id :id} (assoc (data-testing.test-util/from-google-segment)
                                                                    :definition (people-filter :state "TX"))
                         :model/SegmentTest {test-id :id test-eid :entity_id}  {:segment_id   segment-id
                                                                                :inputs       (data-testing.test-util/google-segment-inputs-of-driver)
                                                                                :expectations data-testing.test-util/google-segment-expectations}]
            (run-jobs!)
            (testing "premise: the test is broken"
              (is (false? (:result (finding :segment-test test-id)))))
            (testing "the breaking list, with its default types, holds the segment"
              (is (some #(= {:type "segment" :id segment-id} (select-keys % [:type :id]))
                        (:data (mt/user-http-request :crowberto :get 200 "ee/dependencies/graph/breaking")))))
            (testing "the segment's broken dependents are its test"
              (is (= [{:type "segment-test" :id test-id}]
                     (map #(select-keys % [:type :id])
                          (mt/user-http-request :crowberto :get 200 "ee/dependencies/graph/broken"
                                                :id segment-id :type "segment")))))
            (testing "the lint report names the segment as the cause"
              (is (=? [{:ruleId "test-refusal" :cause {:type "segment" :id segment-id}}]
                      (filter #(= test-eid (:entity_id %))
                              (:results (mt/user-http-request :crowberto :post 200 "ee/lint" {}))))))))))))

(defn- people-count-where
  "The definition of a measure counting the people whose `field-key` is `value`."
  [field-key value]
  (let [mp (mt/metadata-provider)]
    (lib/aggregate (lib/query mp (lib.metadata/table mp (mt/id :people)))
                   (lib/count-where (lib/= (lib.metadata/field mp (mt/id :people field-key)) value)))))

(deftest ^:synchronized measure-subject-edit-test
  (mt/test-driver :postgres
    (mt/with-premium-features #{:dependencies :transforms-testing}
      (mt/with-model-cleanup cleanup-models
        (mt/with-temp [:model/Measure     {measure-id :id} (data-testing.test-util/from-google-measure)
                       :model/MeasureTest {test-id :id}    {:measure_id   measure-id
                                                            :inputs       (data-testing.test-util/google-segment-inputs-of-driver)
                                                            :expectations data-testing.test-util/google-measure-expectations}]
          (check-edit-and-restore!
           :measure-test test-id [:measure measure-id]
           #(refusal-detail? "state" %)
           #(measure/update-measures! [{:id measure-id :definition (people-count-where :state "TX")}])
           #(measure/update-measures! [{:id measure-id :definition (people-count-where :source "Google")}])))))))

(deftest ^:synchronized action-subject-edit-test
  (mt/test-driver :postgres
    (data-testing.test-util/with-actions-test-data-and-a-writable-connection
      (mt/with-additional-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup cleanup-models
          (mt/with-actions [_                   {:type :model :dataset_query (data-testing.test-util/table-query :categories)}
                            {:keys [action-id]} {}]
            (mt/with-temp [:model/ActionTest {test-id :id} {:action_id    action-id
                                                            :parameters   {"id" 1 "name" "Wood"}
                                                            :inputs       [(data-testing.test-util/categories-input)]
                                                            :expectations [(data-testing.test-util/categories-named "Wood Shop" "Food")]}]
              (let [query (:dataset_query (t2/select-one :model/QueryAction :action_id action-id))
                    sql   "UPDATE public.venues SET name = 'x' WHERE id = {{id}}"]
                (check-edit-and-restore!
                 :action-test test-id [:action action-id]
                 #(str/includes? % "venues")
                 #(actions.models/update-action! action-id {:dataset_query (lib/with-native-query query sql)} nil)
                 #(actions.models/update-action! action-id {:dataset_query query} nil))))))))))

(defn- analysis-stale
  "The count of writes that the AnalysisFindingStatus of the entity `entity-type` `id` has not been analyzed since."
  [entity-type id]
  (t2/select-one-fn :stale :model/AnalysisFindingStatus :entity_type entity-type :entity_id id))

(deftest ^:synchronized model-moved-database-implicit-action-analysis-test
  (testing "when a model moves to another database, the dependency job marks the analysis of the tests of its
            implicit actions stale, since their edges change"
    (mt/with-premium-features #{:dependencies :transforms-testing}
      (mt/with-actions-test-data-and-actions-enabled
        (mt/with-temp [:model/Database {other-db :id}         {:engine :h2 :default_schema "PUBLIC" :details {}}
                       :model/Table    {other-categories :id} {:db_id other-db :schema "PUBLIC" :name "CATEGORIES"
                                                               :active true}]
          (mt/with-actions [{model-id :id}      {:type          :model
                                                 :dataset_query (data-testing.test-util/table-query :categories)}
                            {:keys [action-id]} {:type :implicit :kind "row/create"}]
            (mt/with-temp [:model/ActionTest {test-id :id} {:action_id    action-id
                                                            :name         "implicit action test"
                                                            :inputs       [(data-testing.test-util/categories-input)]
                                                            :expectations []}]
              (mt/with-model-cleanup cleanup-models
                (run-jobs!)
                (testing "premise: the analysis job analyzed the test"
                  (is (zero? (analysis-stale :action-test test-id))))
                (let [mp (lib-be/application-database-metadata-provider other-db)]
                  (card/update-cards! [{:id            model-id
                                        :dataset_query (lib/query mp (lib.metadata/table mp other-categories))}]))
                (testing "premise: the model's update leaves the test's analysis as it was"
                  (is (zero? (analysis-stale :action-test test-id))))
                (deps.test/synchronously-run-dependency-job!)
                (is (pos? (analysis-stale :action-test test-id)))))))))))

(deftest ^:synchronized own-edit-test
  (testing "an edit of a broken test's inputs that adds no edge re-analyzes it"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup cleanup-models
          (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query :state "TX")}
                         :model/CardTest {test-id :id} {:card_id      card-id
                                                        :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                        :expectations [no-negative-ids]}]
            (run-jobs!)
            (testing "control: the test's input lacks a column the card reads"
              (is (false? (:result (finding :card-test test-id)))))
            (testing "declaring the column, an edit that keeps the input's table, clears the finding"
              (card-test/update-card-tests! [{:id test-id :inputs [(data-testing.test-util/people-rows-input "id" "state")]}])
              (run-jobs!)
              (is (= {:result true :errors #{}} (finding :card-test test-id))))))))))

(defn- fixture
  "A fixture named `fixture-name` with the columns named `column-names` and no rows."
  [fixture-name & column-names]
  {:name         fixture-name
   :creator_id   (mt/user->id :crowberto)
   :columns      (mapv (fn [column-name] {:name column-name :cast_type "INTEGER"}) column-names)
   :rows         []})

(defn- fixture-input
  "An input standing in for the people table with the rows of the fixture whose entity id is `fixture-eid`."
  [fixture-eid]
  {:table {:schema "public" :name "people"} :format :fixture :fixture_id fixture-eid})

(deftest ^:synchronized fixture-test
  (mt/test-driver :postgres
    (mt/with-premium-features #{:dependencies :transforms-testing}
      (mt/with-model-cleanup (into [:model/TestFixture] cleanup-models)
        (mt/with-temp [:model/Card {card-id :id} {:dataset_query (people-query)}]
          (let [[{fixture-id :id fixture-eid :entity_id}] (test-fixture/create-test-fixtures! [(fixture "people" "id")])]
            (mt/with-temp [:model/CardTest {test-id :id} {:card_id      card-id
                                                          :inputs       [(fixture-input fixture-eid)]
                                                          :expectations [no-negative-ids]}]
              (run-jobs!)
              (testing "control: the test of a fixture that holds every column the card reads can run"
                (is (= {:result true :errors #{}} (finding :card-test test-id))))
              (testing "a fixture whose columns no longer hold one the card reads breaks the test"
                (test-fixture/update-test-fixtures! [{:id fixture-id :columns [{:name "other" :cast_type "INTEGER"}]}])
                (run-jobs!)
                (is (false? (:result (finding :card-test test-id)))))
              (testing "a deleted fixture breaks the test"
                (test-fixture/update-test-fixtures! [{:id fixture-id :columns [{:name "id" :cast_type "INTEGER"}]}])
                (run-jobs!)
                (is (true? (:result (finding :card-test test-id))))
                (test-fixture/delete-test-fixtures! [fixture-id])
                (run-jobs!)
                (is (=? {:result false
                         :errors [{:type :test-refusal :detail #(str/includes? % fixture-eid) :cause [:card card-id]}]}
                        (update (finding :card-test test-id) :errors vec)))))))))))

(deftest ^:synchronized late-fixture-test
  (testing "a test that names a fixture this instance lacks is broken, and fine once the fixture is created"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup (into [:model/TestFixture] cleanup-models)
          (let [fixture-eid "abcdefghijklmnopqrstu"]
            (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query)}
                           :model/CardTest {test-id :id} {:card_id      card-id
                                                          :inputs       [(fixture-input fixture-eid)]
                                                          :expectations [no-negative-ids]}]
              (run-jobs!)
              (is (false? (:result (finding :card-test test-id))))
              (test-fixture/create-test-fixtures! [(assoc (fixture "people" "id") :entity_id fixture-eid)])
              (run-jobs!)
              (is (= {:result true :errors #{}} (finding :card-test test-id))))))))))

(deftest ^:synchronized late-fixture-statement-count-test
  (testing "creating fixtures marks the tests that name them with statements that do not grow with the fixtures"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup [:model/TestFixture]
          (let [create! (fn [n]
                          (deps.test/app-db-statements
                           #(test-fixture/create-test-fixtures! (mapv (fn [i] (fixture (str "f" i) "id")) (range n)))))]
            (create! 1)
            (is (= (count (create! 2)) (count (create! 6))))))))))

(deftest ^:synchronized analysis-statement-count-test
  (testing "the analysis job analyzes saved tests with statements that do not grow with the tests, apart from the
            query processor's read of the remapped databases, once for each query it compiles"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup (into [:model/CardTest] cleanup-models)
          (mt/with-temp [:model/Card {card-id :id} {:dataset_query (people-query :state "TX")}]
            (let [statements (fn [n]
                               (t2/delete! :model/CardTest :card_id card-id)
                               (t2/insert! :model/CardTest
                                           (vec (for [i (range n)]
                                                  {:card_id      card-id
                                                   :creator_id   (mt/user->id :crowberto)
                                                   :name         (str "test " i)
                                                   :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                   :expectations [no-negative-ids]})))
                               (deps.test/synchronously-run-dependency-job!)
                               (group-by #(boolean (re-find #"table_remapping" %))
                                         (deps.test/app-db-statements deps.test/run-analysis-finding-job!)))]
              (statements 1)
              (let [two (statements 2)
                    six (statements 6)]
                (testing "premise: the job analyzed each test, compiling its query once"
                  (is (= [2 6] [(count (two true)) (count (six true))])))
                (is (= (count (two false)) (count (six false))))))))))))

(deftest ^:synchronized environment-refusal-test
  (testing "a test whose database cannot run tests is not reported broken"
    (mt/with-premium-features #{:dependencies :transforms-testing}
      (mt/with-model-cleanup cleanup-models
        (let [inputs       [(data-testing.test-util/people-rows-input "id")]
              expectations [no-negative-ids]]
          (testing "control: on Postgres, the test of a card that reads a column the inputs lack is broken"
            (mt/test-driver :postgres
              (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query :state "TX")}
                             :model/CardTest {test-id :id} {:card_id card-id :inputs inputs :expectations expectations}]
                (run-jobs!)
                (is (false? (:result (finding :card-test test-id)))))))
          (testing "on H2, whose driver runs no test, the same test is not"
            (mt/test-driver :h2
              (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query :state "TX")}
                             :model/CardTest {test-id :id} {:card_id card-id :inputs inputs :expectations expectations}]
                (run-jobs!)
                (is (= {:result true :errors #{}} (finding :card-test test-id)))))))))))

(defn- analyzed-among!
  "The `[entity-type id]` among `entities` that `thunk` analyzes."
  [entities thunk]
  (let [analyzed (atom #{})
        upsert!  (mt/original-fn #'models.analysis-finding/upsert-analyses!)]
    (mt/with-dynamic-fn-redefs [models.analysis-finding/upsert-analyses!
                                (fn [entity-type id->analysis]
                                  (swap! analyzed into (map (fn [id] [entity-type id])) (keys id->analysis))
                                  (upsert! entity-type id->analysis))]
      (thunk))
    (into #{} (filter (set entities)) @analyzed)))

(deftest ^:synchronized analysis-version-test
  (testing "a new version of the analysis of tests re-analyzes the tests and nothing else"
    (mt/test-driver :postgres
      (mt/with-premium-features #{:dependencies :transforms-testing}
        (mt/with-model-cleanup cleanup-models
          (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query)}
                         :model/CardTest {test-id :id} {:card_id      card-id
                                                        :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                        :expectations [no-negative-ids]}]
            (run-jobs!)
            (let [entities [[:card card-id] [:card-test test-id]]]
              (testing "control: with nothing changed, nothing is analyzed again"
                (is (= #{} (analyzed-among! entities run-jobs!))))
              (let [version (data-testing.analysis/analysis-version)]
                (mt/with-dynamic-fn-redefs [data-testing.analysis/analysis-version (constantly (+ 2 version))]
                  (is (= #{[:card-test test-id]} (analyzed-among! entities run-jobs!))))))))))))

(deftest ^:synchronized feature-test
  (testing "while the token lacks the data-testing feature, no test is reported broken; a change of the feature re-analyzes every test"
    (mt/test-driver :postgres
      (mt/with-model-cleanup cleanup-models
        (mt/with-temp [:model/Card     {card-id :id} {:dataset_query (people-query :state "TX")}
                       :model/CardTest {test-id :id} {:card_id      card-id
                                                      :inputs       [(data-testing.test-util/people-rows-input "id")]
                                                      :expectations [no-negative-ids]}]
          (mt/with-premium-features #{:dependencies :transforms-testing}
            (run-jobs!)
            (is (false? (:result (finding :card-test test-id)))))
          (mt/with-premium-features #{:dependencies}
            (run-jobs!)
            (is (= {:result true :errors #{}} (finding :card-test test-id))))
          (mt/with-premium-features #{:dependencies :transforms-testing}
            (run-jobs!)
            (is (false? (:result (finding :card-test test-id))))))))))
