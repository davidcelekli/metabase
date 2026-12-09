import { useMemo, useState } from "react";
import { t } from "ttag";

import { Select } from "metabase/ui";
import { useSetDataAppAllowedHttpActionsMutation } from "metabase-enterprise/api";
import { ChangeConfirmModal } from "metabase-enterprise/http-actions/components/ChangeConfirmModal";
import { SHORT_INPUT_WIDTH } from "metabase-enterprise/http-actions/utils";
import type { DataApp, HttpAction } from "metabase-types/api";

type AllowHttpActionModalProps = {
  app: DataApp;
  /** The live HTTP actions. */
  httpActions: HttpAction[];
  onClose: () => void;
};

export function AllowHttpActionModal({
  app,
  httpActions,
  onClose,
}: AllowHttpActionModalProps) {
  const [selectedAction, setSelectedAction] = useState<HttpAction>();
  const [setAllowedHttpActions] = useSetDataAppAllowedHttpActionsMutation();

  const options = useMemo(
    () =>
      httpActions
        .filter(
          (action) => !app.allowed_http_actions.includes(action.entity_id),
        )
        .map((action) => ({ value: action.entity_id, label: action.name })),
    [httpActions, app.allowed_http_actions],
  );

  const handleAllow = async () => {
    if (selectedAction !== undefined) {
      await setAllowedHttpActions({
        slug: app.slug,
        entity_ids: [...app.allowed_http_actions, selectedAction.entity_id],
      }).unwrap();
    }
  };

  return (
    <ChangeConfirmModal
      title={t`Allow an HTTP action in ${app.name}`}
      content={
        <Select
          label={t`HTTP action`}
          placeholder={t`Pick an HTTP action`}
          data={options}
          value={selectedAction?.entity_id ?? null}
          searchable
          nothingFoundMessage={t`No HTTP actions to allow`}
          w={SHORT_INPUT_WIDTH}
          onChange={(entityId) =>
            setSelectedAction(
              httpActions.find((action) => action.entity_id === entityId),
            )
          }
        />
      }
      message={t`A viewer can run it when one of their groups can view its folder in Data actions. The app's Permissions tab lists the groups that can't.`}
      confirmButtonText={t`Allow`}
      confirmButtonProps={{
        color: "brand",
        disabled: selectedAction === undefined,
      }}
      successMessage={t`HTTP action allowed`}
      onConfirm={handleAllow}
      onClose={onClose}
    />
  );
}
