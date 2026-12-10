(ns metabase.lib.set-operation.view
  "A workable query-view of a set-operation branch — [[query-for-branch]]. Split from `metabase.lib.set-operation` so
  that `lib.walk` can require this without pulling in `lib.metadata.calculation` (which `lib.set-operation` itself
  uses for `returned-columns` and construction-time validation)."
  (:require
   [metabase.util.performance :as perf]))

(defn query-for-branch
  "A workable query for a `branch` of `query`'s set-operation, with the outer's `:database` and `:lib/metadata`
  re-attached so the branch can be resolved in isolation."
  [query branch]
  (merge (perf/select-keys query [:database :lib/metadata]) branch))
