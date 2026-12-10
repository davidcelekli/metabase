(ns metabase-enterprise.data-testing.analysis
  "The dependency analysis of a saved test: whether it could still run as written, checked as a run checks it before it
  connects, for no user."
  (:require
   [metabase-enterprise.data-testing.errors :as data-testing.errors]
   [metabase-enterprise.data-testing.runner :as data-testing.runner]
   [metabase.api.common :as api]
   [metabase.dependencies.core :as dependencies]
   [metabase.lib.core :as lib]
   [metabase.lib.schema.validate :as lib.schema.validate]
   [metabase.premium-features.core :as premium-features]
   [metabase.util :as u]
   [metabase.util.i18n :refer [tru]]
   [metabase.util.malli :as mu]))

(set! *warn-on-reflection* true)

(def ^:private base-version
  "The version of the analysis of saved tests, apart from the premium feature. Increment it when the checks of a test's
  validation change, so that the analysis job analyzes every saved test again, and nothing else.

  Version history:
  - 1: Initial version"
  1)

(mu/defn analysis-version :- pos-int?
  "The version of the analysis of saved tests: [[base-version]], and whether the token has the data-testing feature,
  so that a change of either has the analysis job analyze every saved test again."
  []
  (+ (* 2 base-version)
     (if (premium-features/has-feature? :transforms-testing) 1 0)))

(def ^:private unflagged-refusals
  "The refusals that do not make a test broken: they are about the subject's state or its database's setup, which
  refuse a run of any test there, or about who runs the test."
  #{::data-testing.errors/archived-subject
    ::data-testing.errors/unsupported-driver
    ::data-testing.errors/actions-disabled
    ::data-testing.errors/shared-write-login
    ::data-testing.errors/impersonated-user
    ::data-testing.errors/unreadable-fixture})

(mu/defn- refusal :- [:maybe ::lib.schema.validate/error-with-source]
  "The error of a test of the subject `subject-id`, a `subject-type`, whose validation threw `e`, naming the subject as
  its cause, or nil when `e` does not make the test broken. Rethrows an exception that is not a refusal."
  [subject-type :- ::lib.schema.validate/source-entity-type
   subject-id   :- pos-int?
   e            :- [:fn #(instance? clojure.lang.ExceptionInfo %)]]
  (let [{:keys [error-type status-code]} (ex-data e)
        error                            (fn [message]
                                           (assoc (lib/test-refusal-error message)
                                                  :source-entity-type subject-type
                                                  :source-entity-id   subject-id))]
    (cond
      (unflagged-refusals error-type) nil
      error-type                      (error (ex-message e))
      ;; Only a missing Database or Action is refused with a bare 404: a subject's tests are deleted with it.
      (= 404 status-code)             (error (tru "The subject of this test, or its database, no longer exists."))
      :else                           (throw e))))

(mu/defn with-subjects :- [:sequential :map]
  "The saved tests `saved-tests` of the model whose saved-test spec is `test-spec`, each with its subject, or nil when
  it has none, in its metadata, which [[analysis]] reads: the subjects are loaded together."
  [{:keys [subject-key subjects]} :- :map
   saved-tests                    :- [:sequential :map]]
  (let [id->subject (u/index-by :id (subjects (into [] (comp (keep subject-key) (distinct)) saved-tests)))]
    (dependencies/with-row-values saved-tests ::subject #(id->subject (subject-key %)))))

(mu/defn- hydrated-subject :- [:maybe :map]
  "The subject [[with-subjects]] gave `saved-test`, which throws the typed refusal of a subject no test could run, or
  a 404 when there is none."
  [{:keys [check-testable]} :- :map
   saved-test               :- :map]
  (let [subject (api/check-404 (dependencies/row-value saved-test ::subject))]
    (when check-testable
      (check-testable subject))
    subject))

(mu/defn analysis :- [:set ::lib.schema.validate/error-with-source]
  "The errors of `saved-test`, a saved test of the model whose saved-test spec is `test-spec`, with its subject from
  [[with-subjects]]: the refusal a run of it would give before it connects, unless that refusal is about its
  subject's state, its database or who runs it. None while the token lacks the data-testing feature."
  [{:keys [test-type subject-key] :as test-spec} :- :map
   saved-test                                   :- :map]
  (if-not (premium-features/has-feature? :transforms-testing)
    #{}
    (let [subject-id (subject-key saved-test)]
      (try
        (data-testing.runner/validate-test-for-no-user test-type
                                                       (hydrated-subject test-spec saved-test)
                                                       (data-testing.runner/test-definition saved-test))
        #{}
        (catch clojure.lang.ExceptionInfo e
          (if-let [error (refusal test-type subject-id e)]
            #{error}
            #{}))))))
