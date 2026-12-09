import { t } from "ttag";

import * as Urls from "metabase/urls";
import type { WritebackActionId } from "metabase-types/api";

export type HttpActionPageTab = "definition" | Urls.DataStudioHttpActionTab;

/** The tab that the optional `:tab` segment of the URL names among `tabs`; undefined for one it doesn't have. */
export function getHttpActionPageTab<T extends HttpActionPageTab>(
  segment: string | undefined,
  tabs: readonly T[],
): T | undefined {
  return tabs.find((tab) =>
    segment === undefined
      ? tab === "definition"
      : tab !== "definition" && tab === segment,
  );
}

/** The URL of `tab` of the page of the action with `actionId`. */
export function getHttpActionPageTabUrl(
  actionId: WritebackActionId,
  tab: HttpActionPageTab,
): string {
  return Urls.dataStudioHttpAction(
    actionId,
    tab === "definition" ? undefined : tab,
  );
}

const TAB_LABELS: Record<HttpActionPageTab, () => string> = {
  definition: () => t`Definition`,
  parameters: () => t`Parameters`,
  response: () => t`Response`,
  test: () => t`Test`,
  dependencies: () => t`Dependencies`,
};

export function getHttpActionPageTabLabel(tab: HttpActionPageTab): string {
  return TAB_LABELS[tab]();
}
