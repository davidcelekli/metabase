import { msgid, ngettext, t } from "ttag";

import { Box } from "metabase/ui";
import { EMPTY_CELL_PLACEHOLDER } from "metabase/utils/constants";
import { useGetDataAppGroupPermissionWarningsQuery } from "metabase-enterprise/api";
import type { DataApp, DataAppGroup } from "metabase-types/api";

type DataAppGroupHttpActionsProps = {
  app: DataApp;
  group: DataAppGroup;
};

/** Whether the group can run every HTTP action that the app lists. */
export function DataAppGroupHttpActions({
  app,
  group,
}: DataAppGroupHttpActionsProps) {
  const { data: warnings } = useGetDataAppGroupPermissionWarningsQuery(
    app.slug,
  );

  if (warnings === undefined) {
    return EMPTY_CELL_PLACEHOLDER;
  }

  const actionCount =
    warnings.find(({ group_id }) => group_id === group.id)?.missing_actions
      .length ?? 0;
  if (actionCount === 0) {
    return t`All actions`;
  }

  return (
    <Box c="feedback-negative">
      {ngettext(
        msgid`Missing ${actionCount} action`,
        `Missing ${actionCount} actions`,
        actionCount,
      )}
    </Box>
  );
}
