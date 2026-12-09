(ns metabase-enterprise.data-apps.models.data-app-allowed-http-action
  "`:model/DataAppAllowedHttpAction`, an HTTP action a data app may call, a child of its DataApp. It names the action by
  entity id, with no foreign key: the reference outlives the action, and an import keeps ids the instance lacks."
  (:require
   [metabase.app-db.copy-spec :as app-db-copy]
   [metabase.app-db.core :as app-db]
   [metabase.data-apps.schema :as data-apps.schema]
   [metabase.serialization.core :as serialization]
   [metabase.util.malli :as mu]
   [metabase.util.malli.schema :as ms]
   [methodical.core :as methodical]
   [toucan2.core :as t2]))

(set! *warn-on-reflection* true)

(methodical/defmethod t2/table-name :model/DataAppAllowedHttpAction [_model] :data_app_allowed_http_action)

(doto :model/DataAppAllowedHttpAction
  (derive :metabase/model)
  (derive :hook/worktree-id))

;;; ----------------------------------------------------- Writes -----------------------------------------------------

(mu/defn create-data-app-allowed-http-actions! :- [:sequential ::data-apps.schema/data-app-allowed-http-action]
  "Insert the DataAppAllowedHttpAction `rows` in one transaction, publishing nothing, and return the inserted rows."
  [rows :- [:sequential ::data-apps.schema/data-app-allowed-http-action.create]]
  (app-db/create-batched! :model/DataAppAllowedHttpAction rows {}))

(mu/defn delete-data-app-allowed-http-actions! :- :nil
  "Delete the DataAppAllowedHttpActions with `ids` in one transaction, publishing nothing."
  [ids :- [:sequential ms/PositiveInt]]
  (app-db/delete-batched! :model/DataAppAllowedHttpAction ids {}))

;;; ----------------------------------------------------- Specs ------------------------------------------------------

(defmethod app-db-copy/spec :model/DataAppAllowedHttpAction [_model]
  {:skip? true})

(defmethod serialization/spec :model/DataAppAllowedHttpAction [_]
  ;; The identity holds the app, so that apps of one import that allow the same action each match their own row.
  {:schema    ::data-apps.schema/external-data-app-allowed-http-action
   :copy      [:action_entity_id]
   :identity  [:data_app_id :action_entity_id]
   :transform {:data_app_id serialization/import-only-transform}
   :parent    {:model :model/DataApp :key :data_app_id :order :action_entity_id}
   :insert!   create-data-app-allowed-http-actions!
   ;; Every column it copies is in its identity, so a row that an import matches has nothing to change.
   :update!   identity
   :delete!   delete-data-app-allowed-http-actions!})
