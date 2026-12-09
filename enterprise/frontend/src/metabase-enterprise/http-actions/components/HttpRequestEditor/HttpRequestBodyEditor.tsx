import { match } from "ts-pattern";
import { t } from "ttag";

import { Select, Text } from "metabase/ui";
import type { HttpActionBody, HttpRequestMethod } from "metabase-types/api";

import { CodeField, FormSection } from "../HttpActionForm";

import { HttpRequestEntryList } from "./HttpRequestEntryList";

type HttpRequestBodyEditorProps = {
  method: HttpRequestMethod;
  body: HttpActionBody | undefined;
};

export function HttpRequestBodyEditor({
  method,
  body = { type: "none" },
}: HttpRequestBodyEditorProps) {
  const bodyTypes = getBodyTypes();

  return (
    <FormSection
      label={t`Body`}
      description={bodyTypes[body.type].description}
      actions={
        <Select
          w="8rem"
          data={Object.entries(bodyTypes).map(([value, { label }]) => ({
            value,
            label,
          }))}
          value={body.type}
          aria-label={t`Body type`}
          disabled
        />
      }
    >
      {match(body)
        .with({ type: "json" }, ({ content }) => (
          <CodeField
            value={toJsonText(content)}
            label={t`JSON body`}
            language="json"
          />
        ))
        .with({ type: "form" }, ({ content }) => (
          <HttpRequestEntryList
            entries={content}
            nameLabel={t`Form field name`}
            valueLabel={t`Form field value`}
            emptyMessage={t`No form fields`}
          />
        ))
        .with({ type: "text" }, ({ content }) => (
          <CodeField value={content} label={t`Text body`} language="text" />
        ))
        .with({ type: "none" }, () => (
          <Text c="text-secondary">
            {method === "GET"
              ? t`A GET request can't have a body.`
              : t`No body`}
          </Text>
        ))
        .exhaustive()}
    </FormSection>
  );
}

function toJsonText(content: unknown): string {
  return JSON.stringify(content, null, 2);
}

function getBodyTypes(): Record<
  HttpActionBody["type"],
  { label: string; description?: string }
> {
  return {
    json: {
      label: t`JSON`,
      description: t`Sent as JSON. A value that is only a placeholder keeps its type, so a number stays a number. A missing optional value leaves its key out.`,
    },
    form: { label: t`Form`, description: t`Sent URL-encoded, as a form.` },
    text: { label: t`Text`, description: t`Sent as plain text, as it is.` },
    none: { label: t`None` },
  };
}
