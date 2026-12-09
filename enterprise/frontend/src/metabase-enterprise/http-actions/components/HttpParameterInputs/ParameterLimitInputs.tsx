import { t } from "ttag";

import { Group, NumberInput } from "metabase/ui";

import { NUMBER_INPUT_WIDTH } from "../../utils";

import {
  DEFAULT_MAX_LIST_ITEMS,
  DEFAULT_MAX_STRING_LENGTH,
  type HttpParameterLimitField,
  type HttpParameterLimits,
  type HttpParameterType,
  INLINE_INPUT_WRAPPER_ORDER,
  LIMIT_FIELDS,
} from "./utils";

type ParameterLimitInputsProps = {
  /** The type of the parameter, or of a list's items. */
  type: HttpParameterType;
  limits: HttpParameterLimits;
};

/**
 * The limits a parameter of `type` can have, in disabled inputs in a row with other inputs: a minimum and a maximum for
 * a number, a maximum length for a string, and a minimum and a maximum number of items for a list. Nothing for a type
 * without limits.
 */
export function ParameterLimitInputs({
  type,
  limits,
}: ParameterLimitInputsProps) {
  const fields = LIMIT_FIELDS[type];
  if (fields.length === 0) {
    return null;
  }
  const texts = getLimitTexts();
  return (
    <Group align="flex-start">
      {fields.map((field) => (
        <NumberInput
          key={field}
          w={NUMBER_INPUT_WIDTH}
          inputWrapperOrder={INLINE_INPUT_WRAPPER_ORDER}
          label={texts[field].label}
          placeholder={texts[field].placeholder}
          value={limits[field] ?? ""}
          disabled
        />
      ))}
    </Group>
  );
}

function getLimitTexts(): Record<
  HttpParameterLimitField,
  { label: string; placeholder: string }
> {
  return {
    min: { label: t`Minimum`, placeholder: t`No minimum` },
    max: { label: t`Maximum`, placeholder: t`No maximum` },
    max_length: {
      label: t`Maximum length`,
      placeholder: String(DEFAULT_MAX_STRING_LENGTH),
    },
    min_items: { label: t`Minimum items`, placeholder: t`No minimum` },
    max_items: {
      label: t`Maximum items`,
      placeholder: String(DEFAULT_MAX_LIST_ITEMS),
    },
  };
}
