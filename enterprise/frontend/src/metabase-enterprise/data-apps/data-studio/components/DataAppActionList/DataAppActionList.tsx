import { useDisclosure } from "@mantine/hooks";
import { useCallback, useMemo } from "react";
import { t } from "ttag";

import { useListCollectionItemsQuery } from "metabase/api";
import { useMetadataToasts } from "metabase/common/hooks";
import { getIsCurrentWorktreeReadOnly } from "metabase/common/remote-sync/selectors";
import { useSelector } from "metabase/redux";
import { Alert, Button, Icon } from "metabase/ui";
import {
  useGetDataAppQuery,
  useListHttpActionsQuery,
  useListHttpServicesQuery,
  useSetDataAppAllowedHttpActionsMutation,
} from "metabase-enterprise/api";
import { HttpListTable } from "metabase-enterprise/http-actions/components/HttpListTable";
import { ManagedInGitBanner } from "metabase-enterprise/http-actions/components/ManagedInGitBanner";
import type { BaseEntityId, DataApp } from "metabase-types/api";

import { AllowHttpActionModal } from "./AllowHttpActionModal";
import { getColumns, getRows } from "./utils";

type DataAppActionListProps = {
  app: DataApp;
};

/**
 * The actions the app may run: those in its collection, and the HTTP actions on its allowed list, which can be
 * changed here unless remote sync is read-only.
 */
export function DataAppActionList({ app }: DataAppActionListProps) {
  const [isAllowing, { open: openAllowing, close: closeAllowing }] =
    useDisclosure(false);
  const isRemoteSyncReadOnly = useSelector(getIsCurrentWorktreeReadOnly);

  const collectionActionsQuery = useListCollectionItemsQuery({
    id: app.resource_collection_id,
    models: ["action"],
  });
  const httpActionsQuery = useListHttpActionsQuery();
  const servicesQuery = useListHttpServicesQuery();
  const [setAllowedHttpActions, { isLoading: isSaving }] =
    useSetDataAppAllowedHttpActionsMutation();
  const { isFetching: isAppFetching } = useGetDataAppQuery(app.slug);
  // A change sends the whole list, so the next one waits until the app is read back with the last one saved.
  const isChangePending = isSaving || isAppFetching;
  const { sendErrorToast } = useMetadataToasts();

  const rows = useMemo(
    () =>
      getRows({
        app,
        collectionActions: collectionActionsQuery.data?.data ?? [],
        httpActions: httpActionsQuery.data,
        services: servicesQuery.data ?? [],
      }),
    [
      app,
      collectionActionsQuery.data,
      httpActionsQuery.data,
      servicesQuery.data,
    ],
  );

  const handleRemove = useCallback(
    async (entityId: BaseEntityId) => {
      const { error } = await setAllowedHttpActions({
        slug: app.slug,
        entity_ids: app.allowed_http_actions.filter((id) => id !== entityId),
      });
      if (error) {
        sendErrorToast(t`Failed to update the allowed actions`);
      }
    },
    [app.slug, app.allowed_http_actions, setAllowedHttpActions, sendErrorToast],
  );

  const columns = useMemo(
    () =>
      getColumns({
        onRemove: isRemoteSyncReadOnly ? undefined : handleRemove,
        isChangePending,
      }),
    [isRemoteSyncReadOnly, handleRemove, isChangePending],
  );

  const isLoading =
    collectionActionsQuery.isLoading ||
    httpActionsQuery.isLoading ||
    servicesQuery.isLoading;

  return (
    <>
      <HttpListTable
        rows={rows}
        columns={columns}
        isLoading={isLoading}
        error={collectionActionsQuery.error}
        emptyMessage={t`No actions yet`}
        notFoundMessage={t`Nothing found`}
        skeletonColumnWidths={[0.4, 0.3, 0.25, 0.05]}
        banner={
          <>
            {isRemoteSyncReadOnly && (
              <ManagedInGitBanner>
                {t`Remote sync is read-only, so the app's allowed HTTP actions can only be changed in the repository.`}
              </ManagedInGitBanner>
            )}
            {httpActionsQuery.isError && (
              <Alert color="error" icon={<Icon name="warning" />} flex="none">
                {t`The HTTP actions couldn't be loaded, so the app's allowed ones aren't listed.`}
              </Alert>
            )}
          </>
        }
        toolbar={
          !isRemoteSyncReadOnly && (
            <Button
              leftSection={<Icon name="add" />}
              disabled={isChangePending || httpActionsQuery.isError}
              onClick={openAllowing}
            >
              {t`Allow HTTP action`}
            </Button>
          )
        }
        getRowUrl={(row) => row.url}
      />
      {isAllowing && (
        <AllowHttpActionModal
          app={app}
          httpActions={httpActionsQuery.data ?? []}
          onClose={closeAllowing}
        />
      )}
    </>
  );
}
