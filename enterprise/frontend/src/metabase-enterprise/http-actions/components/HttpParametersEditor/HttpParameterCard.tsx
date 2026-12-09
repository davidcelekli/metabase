import { t } from "ttag";

import {
  Badge,
  Group,
  Select,
  Switch,
  TagsInput,
  TextInput,
  Textarea,
} from "metabase/ui";
import { titleize } from "metabase/utils/formatting/strings";

import { type ParameterItem, SHORT_INPUT_WIDTH } from "../../utils";
import {
  INLINE_INPUT_WRAPPER_ORDER,
  ParameterLimitInputs,
  ParameterValueField,
  getParameterLimits,
} from "../HttpParameterInputs";

import { ParameterCard } from "./ParameterCard";
import { getListItemTypeOptions, getParameterTypeOptions } from "./utils";

type HttpParameterCardProps = {
  item: ParameterItem;
};

/** A parameter's card with each of its fields in a disabled input. */
export function HttpParameterCard({
  item: { parameter, isUsed },
}: HttpParameterCardProps) {
  return (
    <ParameterCard
      parameter={parameter}
      status={
        !isUsed && (
          <Badge variant="light" color="warning">
            {t`Not used`}
          </Badge>
        )
      }
    >
      <Group gap="md" align="flex-start">
        <TextInput
          w={SHORT_INPUT_WIDTH}
          inputWrapperOrder={INLINE_INPUT_WRAPPER_ORDER}
          label={t`Label`}
          description={t`What a form shows for it.`}
          value={parameter.name ?? ""}
          placeholder={titleize(parameter.slug)}
          disabled
        />
        <Select
          w={SHORT_INPUT_WIDTH}
          inputWrapperOrder={INLINE_INPUT_WRAPPER_ORDER}
          label={t`Type`}
          data={getParameterTypeOptions()}
          value={parameter.type}
          disabled
        />
        {parameter.type === "enum" && (
          <TagsInput
            w={SHORT_INPUT_WIDTH}
            inputWrapperOrder={INLINE_INPUT_WRAPPER_ORDER}
            label={t`Values`}
            description={t`The values it can have.`}
            value={parameter.values}
            disabled
          />
        )}
        {parameter.type === "list" && (
          <Select
            w={SHORT_INPUT_WIDTH}
            inputWrapperOrder={INLINE_INPUT_WRAPPER_ORDER}
            label={t`Item type`}
            data={getListItemTypeOptions()}
            value={parameter.items.type}
            disabled
          />
        )}
        {parameter.type === "list" && parameter.items.type === "enum" && (
          <TagsInput
            w={SHORT_INPUT_WIDTH}
            inputWrapperOrder={INLINE_INPUT_WRAPPER_ORDER}
            label={t`Values`}
            description={t`The values each item can have.`}
            value={parameter.items.values}
            disabled
          />
        )}
      </Group>
      <Textarea
        label={t`Description`}
        value={parameter.description ?? ""}
        disabled
      />
      <Group gap="xl" align="flex-start">
        <Switch
          label={t`Required`}
          checked={parameter.required ?? false}
          disabled
        />
        <Switch
          label={t`Hidden`}
          description={t`The caller can't set it, so it always has its default.`}
          checked={parameter.hidden ?? false}
          disabled
        />
      </Group>
      <Group gap="md" align="flex-start">
        <ParameterValueField
          parameter={parameter}
          value={parameter.default}
          label={t`Default`}
          placeholder={t`No default`}
          isInline
        />
        {parameter.type === "list" && (
          <ParameterLimitInputs
            type={parameter.items.type}
            limits={getParameterLimits(parameter.items)}
          />
        )}
        <ParameterLimitInputs
          type={parameter.type}
          limits={getParameterLimits(parameter)}
        />
      </Group>
    </ParameterCard>
  );
}
