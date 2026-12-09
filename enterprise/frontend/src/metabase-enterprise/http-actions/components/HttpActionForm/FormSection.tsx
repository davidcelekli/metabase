import { type ReactNode, useId } from "react";

import { Group, Stack, Text, Title } from "metabase/ui";

// a button's height, so that a title's line is as tall with actions as without
const TITLE_LINE_HEIGHT = "2rem";

type FormSectionProps = {
  label: ReactNode;
  description?: ReactNode;
  /** What shows on the title's line, such as the body's type. */
  actions?: ReactNode;
  children?: ReactNode;
  "data-testid"?: string;
};

/** A section of an action's page: a region named by its label. */
export function FormSection({
  label,
  description,
  actions,
  children,
  "data-testid": dataTestId,
}: FormSectionProps) {
  const labelId = useId();

  return (
    <Stack
      component="section"
      aria-labelledby={labelId}
      data-testid={dataTestId}
    >
      <Stack gap="sm">
        <Group justify="space-between" wrap="nowrap" mih={TITLE_LINE_HEIGHT}>
          <Title id={labelId} order={4}>
            {label}
          </Title>
          {actions != null && (
            <Group gap="sm" wrap="nowrap">
              {actions}
            </Group>
          )}
        </Group>
        {description != null && <Text c="text-secondary">{description}</Text>}
      </Stack>
      {children}
    </Stack>
  );
}
