import type { ReactNode } from "react";
import { c } from "ttag";

import { Card, Code, Group, Stack, Text } from "metabase/ui";
import { titleize } from "metabase/utils/formatting/strings";
import type { HttpActionParameter } from "metabase-types/api";

import { getParameterTypeLabel } from "./utils";

type ParameterCardProps = {
  parameter: HttpActionParameter;
  description?: string | null;
  /** After the type, such as a badge. */
  status?: ReactNode;
  /** At the right of the header. */
  action?: ReactNode;
  children: ReactNode;
};

/**
 * A card of `parameter`, a region named by its label: a header with the label, the placeholder that uses it and its
 * type, then `description` and `children`.
 */
export function ParameterCard({
  parameter,
  description,
  status,
  action,
  children,
}: ParameterCardProps) {
  const label = parameter.name || titleize(parameter.slug);
  return (
    <Card withBorder component="section" aria-label={label}>
      <Stack gap="md">
        <Stack gap="xs">
          <Group gap="sm" justify="space-between">
            <Group gap="sm">
              <Text fw="bold">{label}</Text>
              <Code>{`{{params.${parameter.slug}}}`}</Code>
              <Text c="text-secondary">{getTypeLabel(parameter)}</Text>
              {status}
            </Group>
            {action}
          </Group>
          {description && <Text c="text-secondary">{description}</Text>}
        </Stack>
        {children}
      </Stack>
    </Card>
  );
}

function getTypeLabel(parameter: HttpActionParameter): string {
  if (parameter.type !== "list") {
    return getParameterTypeLabel(parameter.type);
  }
  const itemTypeLabel = getParameterTypeLabel(parameter.items.type);
  return c("{0} is the type of each item of a list, such as Integer")
    .t`List of ${itemTypeLabel}`;
}
