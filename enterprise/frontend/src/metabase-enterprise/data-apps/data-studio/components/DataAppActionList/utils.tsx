import { t } from "ttag";

import {
  Ellipsified,
  EntityNameCell,
  FixedSizeIcon,
  Menu,
  type TreeTableColumnDef,
} from "metabase/ui";
import * as Urls from "metabase/urls";
import {
  HttpActionStatusBadge,
  getHttpActionServiceLabel,
} from "metabase-enterprise/http-actions/components/HttpActionTable";
import {
  getRowMenuColumn,
  getStatusColumn,
} from "metabase-enterprise/http-actions/components/HttpListTable";
import { HTTP_ACTION_ICON_NAME } from "metabase-enterprise/http-actions/utils";
import type {
  BaseEntityId,
  CollectionItem,
  DataApp,
  HttpAction,
  HttpActionStatus,
  HttpService,
} from "metabase-types/api";
import type { IconName } from "metabase-types/api/icon";

/**
 * A row of a data app's Actions tab: an action in the app's collection, which the app may run without listing it, an
 * HTTP action on its allowed list, or an id on that list that names no live HTTP action.
 */
type DataAppActionRow = {
  id: string;
  name: string;
  icon: IconName;
  /** What the action is: a data action, or the service an HTTP action calls; `null` for an id that names no action. */
  typeLabel: string | null;
  /** The page the row opens, none for an id that names no action. */
  url?: string;
  status?: HttpActionStatus;
  /** The id on the allowed list, which the row's menu removes; none for an action in the collection. */
  entityId?: BaseEntityId;
};

type GetRowsOpts = {
  app: DataApp;
  collectionActions: CollectionItem[];
  /** `undefined` when the HTTP actions couldn't be read, which leaves the allowed ones out rather than missing. */
  httpActions: HttpAction[] | undefined;
  services: HttpService[];
};

export function getRows({
  app,
  collectionActions,
  httpActions,
  services,
}: GetRowsOpts): DataAppActionRow[] {
  const collectionRows = collectionActions.map(
    (item): DataAppActionRow => ({
      id: `collection-action:${item.id}`,
      name: item.name,
      icon: "bolt",
      typeLabel: t`Data action`,
      url: Urls.dataStudioDataAppAction(app.slug, item.id),
    }),
  );
  if (httpActions === undefined) {
    return collectionRows;
  }

  const missingIds = new Set(app.missing_actions);
  const httpActionsByEntityId = new Map(
    httpActions.map((action) => [action.entity_id, action]),
  );
  const allowedRows = app.allowed_http_actions.map(
    (entityId): DataAppActionRow => {
      const action = httpActionsByEntityId.get(entityId);
      // The app's missing_actions decides, but while the action list, which refetches on its own, disagrees, an id it
      // lacks still gets a row, so that it can be removed.
      if (missingIds.has(entityId) || action === undefined) {
        return {
          id: `missing-action:${entityId}`,
          name: t`Missing action ${entityId}`,
          icon: "warning",
          typeLabel: null,
          entityId,
        };
      }
      return {
        id: `http-action:${entityId}`,
        name: action.name,
        icon: HTTP_ACTION_ICON_NAME,
        typeLabel: getHttpActionServiceLabel(action, services),
        url: Urls.dataStudioAction(action.id),
        status: action.status,
        entityId,
      };
    },
  );

  return [...collectionRows, ...allowedRows];
}

type GetColumnsOpts = {
  /** Offered on the rows of the allowed list; without it the list can't be changed. */
  onRemove?: (entityId: BaseEntityId) => void;
  /** Whether the last change to the list is still being saved or read back, which the next one must wait for. */
  isChangePending: boolean;
};

export function getColumns({
  onRemove,
  isChangePending,
}: GetColumnsOpts): TreeTableColumnDef<DataAppActionRow>[] {
  const columns: TreeTableColumnDef<DataAppActionRow>[] = [
    {
      id: "name",
      accessorKey: "name",
      header: t`Name`,
      minWidth: 160,
      cell: ({ row }) => (
        <EntityNameCell icon={row.original.icon} name={row.original.name} />
      ),
    },
    {
      id: "type",
      accessorKey: "typeLabel",
      header: t`Type`,
      minWidth: 160,
      cell: ({ row }) => (
        <Ellipsified>{row.original.typeLabel ?? "-"}</Ellipsified>
      ),
    },
    getStatusColumn(({ status }) =>
      status === undefined ? null : <HttpActionStatusBadge status={status} />,
    ),
  ];

  if (onRemove === undefined) {
    return columns;
  }
  return [
    ...columns,
    getRowMenuColumn(({ entityId }) =>
      entityId === undefined ? undefined : (
        <Menu.Item
          leftSection={<FixedSizeIcon name="trash" />}
          disabled={isChangePending}
          onClick={() => onRemove(entityId)}
        >
          {t`Remove from allowed actions`}
        </Menu.Item>
      ),
    ),
  ];
}
