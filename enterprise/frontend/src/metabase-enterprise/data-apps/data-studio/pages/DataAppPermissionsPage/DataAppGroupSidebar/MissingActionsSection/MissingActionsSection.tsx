import cx from "classnames";
import { useState } from "react";
import { msgid, ngettext, t } from "ttag";

import {
  useLazyGetCollectionPermissionsGraphQuery,
  useUpdateCollectionPermissionsGraphMutation,
} from "metabase/api";
import { getGroupNameLocalized } from "metabase/common/utils/groups";
import CS from "metabase/css/core/index.css";
import { CollectionPermissionsModal } from "metabase/permissions";
import {
  Badge,
  Box,
  Card,
  FixedSizeIcon,
  Group,
  Menu,
  Stack,
  Title,
} from "metabase/ui";
import { ChangeConfirmModal } from "metabase-enterprise/http-actions/components/ChangeConfirmModal";
import { useHttpActionUsages } from "metabase-enterprise/http-actions/hooks/use-http-action-usages";
import { HTTP_ACTION_ICON_NAME } from "metabase-enterprise/http-actions/utils";
import type {
  CollectionPermission,
  CollectionPermissions,
  DataApp,
  DataAppGroup,
  DataAppMissingAction,
  IconName,
} from "metabase-types/api";

import S from "../MissingItem.module.css";

type Folder = NonNullable<DataAppMissingAction["collection"]>;

type ActionModal =
  | { type: "grant"; action: DataAppMissingAction; folder: Folder }
  | { type: "permissions"; action: DataAppMissingAction };

type MissingActionsSectionProps = {
  app: DataApp;
  group: DataAppGroup;
  actions: DataAppMissingAction[];
};

/** The HTTP actions of the app that the group can't run, each with a way to let it. */
export function MissingActionsSection({
  app,
  group,
  actions,
}: MissingActionsSectionProps) {
  const [modal, setModal] = useState<ActionModal>();
  return (
    <Stack role="region" aria-label={t`Missing actions`}>
      <Group gap="sm" wrap="nowrap">
        <Badge color="negative" size="sm">
          {actions.length}
        </Badge>
        <Title order={5}>{t`Missing actions`}</Title>
      </Group>
      <Card p={0} shadow="none" withBorder>
        {actions.map((action) => (
          <MissingActionItem
            key={action.id}
            action={action}
            iconName={HTTP_ACTION_ICON_NAME}
            onGrantAccess={
              action.collection !== null && action.other_action_count === 0
                ? (folder) => setModal({ type: "grant", action, folder })
                : undefined
            }
            onChangePermissions={() =>
              setModal({ type: "permissions", action })
            }
          />
        ))}
      </Card>
      {modal?.type === "grant" && (
        <GrantAccessModal
          app={app}
          group={group}
          action={modal.action}
          folder={modal.folder}
          onClose={() => setModal(undefined)}
        />
      )}
      {modal?.type === "permissions" && (
        <CollectionPermissionsModal
          params={{
            slug:
              modal.action.collection === null
                ? "root"
                : String(modal.action.collection.id),
          }}
          namespace="data-actions"
          onClose={() => setModal(undefined)}
        />
      )}
    </Stack>
  );
}

type MissingActionItemProps = {
  action: DataAppMissingAction;
  iconName: IconName;
  /** Grants the group View access to the action's folder; absent when that would let it run other actions too. */
  onGrantAccess: ((folder: Folder) => void) | undefined;
  onChangePermissions: () => void;
};

function MissingActionItem({
  action,
  iconName,
  onGrantAccess,
  onChangePermissions,
}: MissingActionItemProps) {
  const [isOpened, setIsOpened] = useState(false);
  const { collection, other_action_count: otherCount } = action;

  return (
    <Menu opened={isOpened} onChange={setIsOpened}>
      <Menu.Target>
        <Stack
          className={cx(S.item, { [S.active]: isOpened })}
          p="lg"
          gap="sm"
          aria-label={action.name}
        >
          <Group gap="sm" wrap="nowrap">
            <FixedSizeIcon name={iconName} />
            <Box className={CS.textWrap} lh="1rem">
              {action.name}
            </Box>
          </Group>
          <Stack gap="xs" c="text-secondary" ml="1rem" pl="sm">
            <Box className={CS.textWrap} lh="1rem">
              {collection?.name ?? t`Data actions`}
            </Box>
            {otherCount > 0 && (
              <Box lh="1rem">
                {ngettext(
                  msgid`Shared with ${otherCount} other action`,
                  `Shared with ${otherCount} other actions`,
                  otherCount,
                )}
              </Box>
            )}
          </Stack>
        </Stack>
      </Menu.Target>
      <Menu.Dropdown>
        {onGrantAccess !== undefined && collection !== null && (
          <Menu.Item
            leftSection={<FixedSizeIcon name="check" />}
            onClick={() => onGrantAccess(collection)}
          >
            {t`Grant access`}
          </Menu.Item>
        )}
        <Menu.Item
          leftSection={<FixedSizeIcon name="lock" />}
          onClick={onChangePermissions}
        >
          {t`Change permissions`}
        </Menu.Item>
      </Menu.Dropdown>
    </Menu>
  );
}

type GrantAccessModalProps = {
  app: DataApp;
  group: DataAppGroup;
  action: DataAppMissingAction;
  folder: Folder;
  onClose: () => void;
};

function GrantAccessModal({
  app,
  group,
  action,
  folder,
  onClose,
}: GrantAccessModalProps) {
  const { usages } = useHttpActionUsages();
  const [fetchGraph] = useLazyGetCollectionPermissionsGraphQuery();
  const [updateGraph] = useUpdateCollectionPermissionsGraphMutation();
  const groupName = getGroupNameLocalized(group);
  const otherApps = (usages.get(action.entity_id) ?? []).filter(
    ({ id }) => id !== app.id,
  );

  const grantAccess = async () => {
    const { revision } = await fetchGraph({
      namespace: "data-actions",
    }).unwrap();
    const permission: CollectionPermission = "read";
    const groups: CollectionPermissions = {
      [group.id]: { [folder.id]: permission },
    };
    await updateGraph({ namespace: "data-actions", revision, groups }).unwrap();
  };

  return (
    <ChangeConfirmModal
      title={t`Let ${groupName} run ${action.name}?`}
      affected={{
        label: t`These other apps list it too, and the group's members can run it there as well:`,
        items: otherApps,
      }}
      message={t`The group gets View access to the folder ${folder.name}.`}
      confirmButtonText={t`Grant access`}
      successMessage={t`${groupName} can run ${action.name}`}
      onConfirm={grantAccess}
      onClose={onClose}
    />
  );
}
