import { TextInput } from "metabase/ui";

import { RowList } from "../HttpActionForm";

type HttpRequestEntryListProps = {
  /** Templates by name. */
  entries?: Record<string, string>;
  nameLabel: string;
  valueLabel: string;
  emptyMessage: string;
};

/** Rows of a name and a value: query parameters, headers or form fields. */
export function HttpRequestEntryList({
  entries = {},
  nameLabel,
  valueLabel,
  emptyMessage,
}: HttpRequestEntryListProps) {
  return (
    <RowList
      rows={Object.entries(entries)}
      emptyMessage={emptyMessage}
      renderRow={([name, value]) => (
        <>
          <TextInput flex={1} value={name} aria-label={nameLabel} disabled />
          <TextInput flex={1} value={value} aria-label={valueLabel} disabled />
        </>
      )}
    />
  );
}
