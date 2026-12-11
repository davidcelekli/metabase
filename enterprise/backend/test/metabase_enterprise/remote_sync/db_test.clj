(ns metabase-enterprise.remote-sync.db-test
  (:require
   [clojure.test :refer :all]
   [metabase-enterprise.remote-sync.db :as remote-sync.db]
   [metabase.app-db.core :as mdb]
   [metabase.collections.models.collection :as collection]
   [metabase.remote-sync.worktree-test-util :as worktree.tu]
   [metabase.test :as mt]
   [toucan2.core :as t2]))

(deftest ^:synchronized reads-over-partitions-test
  (let [user-ids [(mt/user->id :rasta) (mt/user->id :crowberto) (mt/user->id :lucky)]]
    (testing "a map from partitions"
      (is (= (set user-ids)
             (set (keys (remote-sync.db/users-by-id user-ids)))
             (set (keys (mt/with-partition-size 2 (remote-sync.db/users-by-id user-ids))))))))
  (mt/with-temp [:model/Collection {coll1 :id :as c1} {}
                 :model/Collection {coll2 :id :as c2} {}
                 :model/Collection {coll3 :id :as c3} {}]
    (testing "a set from partitions"
      (let [eids (mapv :entity_id [c1 c2 c3])]
        (is (= (remote-sync.db/built-in-entity-ids :model/Collection eids)
               (mt/with-partition-size 2 (remote-sync.db/built-in-entity-ids :model/Collection eids))))))
    (testing "rows from partitions"
      (is (= #{coll1 coll2 coll3}
             (set (map :id (mt/with-partition-size 2 (remote-sync.db/rows-not-built-in :model/Collection [coll1 coll2 coll3])))))))))

(deftest built-in-rows-test
  (worktree.tu/with-worktree [worktree-id]
    (mdb/with-worktree-scope worktree-id
      (let [library (collection/library-collection)
            roots   (t2/select :model/Collection :entity_id [:in ["librarylibrarylibrary"
                                                                  "librarylibrarydatadat"
                                                                  "librarylibrarymetrics"]])
            [dashboards plain] (collection/create-collections!
                                [{:name             "Dashboards"
                                  :type             collection/library-dashboards-collection-type
                                  :location         (collection/children-location library)
                                  :entity_id        "librarylibrarydashbrd"
                                  :is_remote_synced true}
                                 {:name "Plain" :location "/"}])
            hourly  (t2/select-one :model/TransformTag :built_in_type "hourly")]
        (mt/with-temp [:model/TransformTag tag  {:name "User tag"}
                       :model/Card         card {:name "Card" :collection_id (:id plain)}]
          (let [collections (conj roots dashboards plain)]
            (testing "the Library, Data and Metrics are built-in, and the Dashboards and other collections are not"
              (is (= 3 (count roots)))
              (is (= (set (map :entity_id roots))
                     (remote-sync.db/built-in-entity-ids :model/Collection (mapv :entity_id collections))))
              (is (= #{(:id dashboards) (:id plain)}
                     (set (map :id (remote-sync.db/rows-not-built-in :model/Collection (mapv :id collections)))))))
            (testing "a tag with a built-in type is built-in, and a user's tag is not"
              (is (= #{(:entity_id hourly)}
                     (remote-sync.db/built-in-entity-ids :model/TransformTag (mapv :entity_id [hourly tag]))))
              (is (= [(:id tag)]
                     (mapv :id (remote-sync.db/rows-not-built-in :model/TransformTag (mapv :id [hourly tag]))))))
            (testing "a model without built-in rows has none"
              (is (= #{} (remote-sync.db/built-in-entity-ids :model/Card [(:entity_id card)])))
              (is (= [(:id card)] (mapv :id (remote-sync.db/rows-not-built-in :model/Card [(:id card)])))))))))))
