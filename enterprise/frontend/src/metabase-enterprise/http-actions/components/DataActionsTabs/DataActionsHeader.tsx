import { t } from "ttag";

import { DataStudioBreadcrumbs } from "metabase/common/data-studio/components/DataStudioBreadcrumbs";
import { PaneHeader } from "metabase/common/data-studio/components/PaneHeader";

import { DataActionsTabs } from "./DataActionsTabs";

/** The header of the Data actions page's Services tab. */
export function DataActionsHeader() {
  return (
    <PaneHeader
      breadcrumbs={
        <DataStudioBreadcrumbs>{t`Data actions`}</DataStudioBreadcrumbs>
      }
      tabs={<DataActionsTabs />}
      mb="lg"
      data-testid="data-actions-header"
    />
  );
}
