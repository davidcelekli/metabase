import { t } from "ttag";

import type { HttpActionListItemType } from "metabase-types/api";

import type { HttpParameterType } from "../HttpParameterInputs";

export function getParameterTypeOptions(): {
  value: HttpParameterType;
  label: string;
}[] {
  return [
    { value: "string", label: t`String` },
    { value: "integer", label: t`Integer` },
    { value: "number", label: t`Number` },
    { value: "boolean", label: t`Boolean` },
    { value: "date", label: t`Date` },
    { value: "datetime", label: t`Date and time` },
    { value: "enum", label: t`Enum` },
    { value: "list", label: t`List` },
  ];
}

export function getListItemTypeOptions() {
  return getParameterTypeOptions().filter(
    (option): option is { value: HttpActionListItemType; label: string } =>
      option.value !== "boolean" && option.value !== "list",
  );
}

export function getParameterTypeLabel(type: HttpParameterType): string {
  return (
    getParameterTypeOptions().find((option) => option.value === type)?.label ??
    type
  );
}
