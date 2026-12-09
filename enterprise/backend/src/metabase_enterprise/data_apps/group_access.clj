(ns metabase-enterprise.data-apps.group-access
  (:require
   [metabase-enterprise.data-apps.checks :as data-apps.checks]
   [metabase-enterprise.data-apps.db :as data-apps.db]
   [metabase-enterprise.dependencies.models.dependency :as models.dependency]
   [metabase.actions.core :as actions]
   [metabase.api.common :as api]
   [metabase.collections.core :as collections]
   [metabase.graph.core :as graph]
   [metabase.permissions.core :as perms]
   [metabase.premium-features.core :as premium-features]
   [metabase.settings.core :as setting]
   [metabase.util.i18n :refer [tru]]
   [toucan2.core :as t2]))

(defn- access-group-ids
  "The ids of the groups other than Administrators that can read the resource collection of `app`."
  [app]
  (if-let [collection-id (:resource_collection_id app)]
    (disj (perms/collection-read-access-group-ids collection-id) (:id (perms/admin-group)))
    #{}))

(defn assigned-groups
  "The groups other than Administrators that can read the resource collection of `app`, with their member counts."
  [app]
  (let [using-tenants? (setting/get :use-tenants)
        group-ids     (access-group-ids app)]
    (mapv (fn [group]
            (assoc group :name (perms/group-display-name group using-tenants?)))
          (t2/hydrate (perms/groups-by-ids group-ids) :member_count))))

(defn- check-assignable-groups
  "Reject missing groups and Administrators. Require the tenants feature for tenant groups."
  [group-ids]
  (let [group-tenant-flags (perms/group-tenant-flags (set group-ids))]
    (api/check-404 (every? #(contains? group-tenant-flags %) group-ids))
    (api/check-400 (not-any? #(= % (:id (perms/admin-group))) group-ids)
                   (tru "Admins cannot be assigned to data apps."))
    (when (some group-tenant-flags group-ids)
      (premium-features/assert-has-feature :tenants (tru "Tenants")))))

(defn- app-collection
  "The resource collection of `app`, or a 404."
  [app]
  (api/check-404 (some-> (:resource_collection_id app) data-apps.db/resource-collection)))

(defn add-groups!
  "Grant groups read access to the resource collection of `app`."
  [app group-ids]
  (let [group-ids  (vec (distinct group-ids))
        collection (app-collection app)]
    (check-assignable-groups group-ids)
    (perms/with-global-permissions-lock
      (t2/with-transaction [_conn]
        (api/check-400 (not-any? (access-group-ids app) group-ids)
                       (tru "One or more groups already have access to this data app."))
        (perms/grant-collection-read-permissions-to-groups! (mapv #(vector % collection) group-ids)))))
  (assigned-groups app))

(defn remove-group!
  "Revoke a group's access to the resource collection of `app`."
  [app group-id]
  (let [collection (app-collection app)]
    (perms/with-global-permissions-lock
      (t2/with-transaction [_conn]
        (api/check-404 (contains? (access-group-ids app) group-id))
        (perms/revoke-collection-permissions! group-id collection))))
  nil)

(defn- group-has-table-access?
  [{:keys [permissions]} group-id {table-id :id database-id :database_id}]
  (some (fn [{permission-table-id :table_id value :perm_value}]
          (and (or (nil? permission-table-id) (= permission-table-id table-id))
               (= value :unrestricted)))
        (get permissions [group-id database-id :perms/view-data])))

(defn- group-table-access
  [group-ids tables]
  (let [table-ids    (mapv :id tables)
        database-ids (into #{} (map :database_id) tables)]
    (when (seq tables)
      {:permissions (group-by (juxt :group_id :db_id :perm_type)
                              (data-apps.db/permissions-for-warnings group-ids database-ids table-ids))})))

(defn- table-details
  [table-ids]
  (->> (t2/hydrate (data-apps.db/active-tables (set table-ids)) :db)
       (map (fn [{:keys [id schema db] table-name :display_name database-id :db_id}]
              {:id id
               :name table-name
               :schema schema
               :database_id database-id
               :database_name (:name db)}))
       (sort-by (juxt :database_name :schema :name))
       vec))

(defn- resource-table-ids
  "The IDs of the tables the cards and actions in the resource collection with `collection-id` read, directly or
  through the cards, measures, segments and snippets they use, with a transform they name standing for its output."
  [collection-id]
  (let [nodes (models.dependency/entities->nodes {:card   (data-apps.db/collection-card-ids collection-id)
                                                  :action (data-apps.db/collection-action-ids collection-id)})
        graph (models.dependency/filtered-graph-dependencies nil {:types #{:action :card :measure :segment :snippet}})
        {:keys [table transform]} (models.dependency/group-nodes (graph/transitive graph (vec nodes)))
        outputs (->> (models.dependency/entities->nodes {:transform transform})
                     models.dependency/direct-dependents
                     vals
                     (apply concat)
                     models.dependency/group-nodes
                     :table)]
    (vec (into (set table) outputs))))

(defn- action-warning
  "The entry of `action`, its `:collection` hydrated, in a group's `:missing_actions`, where `counts` holds the number
  of unarchived actions without a model in each Collection."
  [{:keys [collection collection_id] action-type :type :as action} counts]
  {:id                 (:id action)
   :entity_id          (:entity_id action)
   :name               (:name action)
   :type               (name action-type)
   :collection         (some-> collection (select-keys [:id :name]))
   :other_action_count (max 0 (dec (get counts collection_id 1)))})

(defn permission-warnings
  "The tables and the HTTP actions of `app` that the groups with access to it can't read, including access inherited
  from the matching tenancy: All Users for an internal group, All tenant users for a tenant group. Only the groups
  missing one of them are listed."
  [{collection-id :resource_collection_id :as app}]
  (let [assigned-ids (sort (access-group-ids app))]
    (if (empty? assigned-ids)
      []
      (let [table-ids      (resource-table-ids collection-id)
            tables         (when (seq table-ids) (table-details table-ids))
            tenant-flags   (perms/group-tenant-flags (set assigned-ids))
            all-users-id   (:id (perms/all-users-group))
            all-tenants-id (:id (perms/all-external-users-group))
            access         (group-table-access (into (set assigned-ids) [all-users-id all-tenants-id]) tables)
            actions        (sort-by :name (t2/hydrate (data-apps.checks/listed-http-actions app) :collection))
            collection-ids (mapv :collection_id actions)
            readers        (when (seq actions)
                             (perms/collections-read-access-group-ids collection-ids
                                                                      {:namespace collections/data-actions-ns}))
            counts         (when (seq actions) (actions/action-counts-by-collection collection-ids))]
        (into []
              (keep (fn [group-id]
                      (let [inherited-id    (if (get tenant-flags group-id) all-tenants-id all-users-id)
                            readable?       #(let [reader-ids (get readers (:collection_id %) #{})]
                                               (or (contains? reader-ids group-id) (contains? reader-ids inherited-id)))
                            missing-tables  (filterv #(not (or (group-has-table-access? access group-id %)
                                                               (group-has-table-access? access inherited-id %)))
                                                     tables)
                            missing-actions (into [] (comp (remove readable?) (map #(action-warning % counts))) actions)]
                        (when (or (seq missing-tables) (seq missing-actions))
                          {:group_id group-id :missing_tables missing-tables :missing_actions missing-actions}))))
              assigned-ids)))))
