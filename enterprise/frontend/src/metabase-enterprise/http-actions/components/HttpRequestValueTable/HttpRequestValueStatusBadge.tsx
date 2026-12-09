import { c, t } from "ttag";

import { Badge, type BadgeProps } from "metabase/ui";

type HttpRequestValueStatusBadgeProps = Omit<
  BadgeProps,
  "variant" | "color" | "children"
> & {
  /** Whether this instance has set the secret or variable. */
  isSet: boolean;
  /** What it shows instead of "Not set" when a default applies while it isn't set. */
  defaultLabel?: string;
  /** The value it sends, shown after its state. */
  value?: string;
};

export function HttpRequestValueStatusBadge({
  isSet,
  defaultLabel,
  value,
  ...badgeProps
}: HttpRequestValueStatusBadgeProps) {
  const [color, state] = isSet
    ? (["positive", t`Set`] as const)
    : defaultLabel !== undefined
      ? (["neutral", defaultLabel] as const)
      : (["warning", t`Not set`] as const);
  return (
    <Badge {...badgeProps} variant="light" color={color}>
      {value === undefined
        ? state
        : c(
            "{0} is the state of a secret or variable, such as 'Set' or 'Default in use'. {1} is the value it sends.",
          ).t`${state}: ${value}`}
    </Badge>
  );
}
