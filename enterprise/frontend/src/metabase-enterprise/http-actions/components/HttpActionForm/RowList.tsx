import type { ReactNode } from "react";

import { Group, Stack, Text } from "metabase/ui";

type RowListProps<Row> = {
  rows: readonly Row[];
  emptyMessage: string;
  header?: ReactNode;
  renderRow: (row: Row) => ReactNode;
  renderBelowRow?: (row: Row) => ReactNode;
};

/**
 * `rows`, each the line of inputs `renderRow` gives and what `renderBelowRow` puts under it, after `header`, or
 * `emptyMessage` while there are none.
 */
export function RowList<Row>({
  rows,
  emptyMessage,
  header,
  renderRow,
  renderBelowRow,
}: RowListProps<Row>) {
  if (rows.length === 0) {
    return <Text c="text-secondary">{emptyMessage}</Text>;
  }
  return (
    <Stack gap="sm">
      {header}
      {rows.map((row, index) => (
        <Stack key={index} gap="xs">
          <Group gap="sm" wrap="nowrap" align="flex-start">
            {renderRow(row)}
          </Group>
          {renderBelowRow?.(row)}
        </Stack>
      ))}
    </Stack>
  );
}
