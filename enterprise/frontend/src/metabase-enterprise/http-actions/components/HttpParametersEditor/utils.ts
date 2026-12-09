import { t } from "ttag";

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
  ];
}

export function getParameterTypeLabel(type: HttpParameterType): string {
  return (
    getParameterTypeOptions().find((option) => option.value === type)?.label ??
    type
  );
}
