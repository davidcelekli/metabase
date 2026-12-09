import { t } from "ttag";

import { Group, Select, Stack, TagsInput, Text, TextInput } from "metabase/ui";
import type {
  ActionTestResult,
  HttpAction,
  HttpActionOwnResponse,
  HttpActionResponse,
  HttpActionResultField,
  HttpActionResultFieldType,
} from "metabase-types/api";

import { GRAPHQL_DEFAULT_ERROR_MESSAGE, SHORT_INPUT_WIDTH } from "../../utils";
import { FormSection, RowList } from "../HttpActionForm";

import { HttpActionCacheSection, HttpCacheSection } from "./HttpCacheSection";
import { HttpFailureWhenSection } from "./HttpFailureWhenSection";

const PATH_EXAMPLES = "error.message, errors[0].text, error['detail.text']";

type HttpResponseEditorProps = {
  /** The response the action or the service sets itself. */
  response: HttpActionOwnResponse | null | undefined;
  /** The service's response, of which an action uses each part until it sets its own. */
  inherited?: HttpActionResponse | null;
  /** Whether the action's request has a GraphQL body, whose defaults apply to what neither it nor its service sets. */
  isGraphqlBody?: boolean;
  /** The last test that ran, whose `Cache-Control` the action's cache notes when the setting overrides it. */
  testRun?: ActionTestResult;
  /** For an action: the saved one, whose cache can be cleared, and whether it may write, as a POST that isn't a GraphQL query may. */
  actionCache?: {
    action: HttpAction;
    mayWrite: boolean;
  };
};

/** How an action or a service reads the response; an action's GraphQL body sets defaults. */
export function HttpResponseEditor({
  response,
  inherited,
  isGraphqlBody = false,
  testRun,
  actionCache,
}: HttpResponseEditorProps) {
  const statuses = response?.success_status ?? [];
  const errorMessage = response?.error_message ?? "";
  const result = response?.result ?? {};
  const ownCache = response?.cache;
  const inheritedStatuses = inherited?.success_status ?? [];
  const inheritedResultNames = Object.keys(inherited?.result ?? {});
  const hasStatuses = statuses.length > 0;

  return (
    <Stack gap="2.5rem" data-testid="http-response-editor">
      <FormSection
        label={t`Success statuses`}
        description={t`The statuses that count as success. With none, any 2xx does.`}
      >
        <TagsInput
          maw={SHORT_INPUT_WIDTH}
          value={statuses.map(String)}
          placeholder={hasStatuses ? "" : t`Any 2xx`}
          aria-label={t`Success statuses`}
          disabled
        />
        {!hasStatuses && inheritedStatuses.length > 0 && (
          <InheritedHint value={inheritedStatuses.join(", ")} />
        )}
      </FormSection>
      <FormSection
        label={t`Error message`}
        description={
          isGraphqlBody
            ? t`Where the message is in an error response, which the app shows: ${PATH_EXAMPLES}. Default: ${GRAPHQL_DEFAULT_ERROR_MESSAGE}`
            : t`Where the message is in an error response, which the app shows: ${PATH_EXAMPLES}. Without one, a short text response is shown as it is.`
        }
      >
        <TextInput
          maw={SHORT_INPUT_WIDTH}
          value={errorMessage}
          placeholder={
            inherited?.error_message ??
            (isGraphqlBody ? GRAPHQL_DEFAULT_ERROR_MESSAGE : "error.message")
          }
          aria-label={t`Error message path`}
          disabled
        />
        {errorMessage === "" && inherited?.error_message !== undefined && (
          <InheritedHint value={inherited.error_message} />
        )}
      </FormSection>
      <FormSection
        label={t`Result`}
        description={t`The fields of a successful response that reach the app. Nothing else of the response does. A field without a path is the top-level field of its name.`}
      >
        {Object.keys(result).length === 0 && inheritedResultNames.length > 0 ? (
          <InheritedHint value={inheritedResultNames.join(", ")} />
        ) : (
          <ResultFieldList result={result} />
        )}
      </FormSection>
      <HttpFailureWhenSection
        failureWhen={response?.failure_when}
        inherited={inherited?.failure_when}
        isGraphqlBody={isGraphqlBody}
      />
      {actionCache === undefined ? (
        <HttpCacheSection
          ttlSeconds={ownCache !== false ? ownCache?.ttl_seconds : undefined}
        />
      ) : (
        // an action caches only what its service does, so without a service cache it has no row
        inherited?.cache !== undefined && (
          <HttpActionCacheSection
            cache={ownCache}
            serviceCache={inherited.cache}
            action={actionCache.action}
            mayWrite={actionCache.mayWrite}
            testRun={testRun}
          />
        )
      )}
    </Stack>
  );
}

/** A part of the service's response that an action uses as long as it doesn't set its own. */
function InheritedHint({ value }: { value: string }) {
  return <Text c="text-secondary">{t`From the service: ${value}`}</Text>;
}

function getResultTypeOptions(): {
  value: HttpActionResultFieldType | "enum";
  label: string;
}[] {
  return [
    { value: "string", label: t`String` },
    { value: "integer", label: t`Integer` },
    { value: "number", label: t`Number` },
    { value: "boolean", label: t`Boolean` },
    { value: "enum", label: t`Enum` },
    { value: "json", label: t`JSON` },
  ];
}

type ResultFieldListProps = {
  result: Record<string, HttpActionResultField>;
};

function ResultFieldList({ result }: ResultFieldListProps) {
  return (
    <RowList
      rows={Object.entries(result)}
      emptyMessage={t`No result fields. The app gets an empty result.`}
      header={
        <Group gap="sm" wrap="nowrap">
          <Text flex={1} fw="bold">{t`Name`}</Text>
          <Text flex={1} fw="bold">{t`Path`}</Text>
          <Text w="10rem" fw="bold">{t`Type`}</Text>
        </Group>
      }
      renderRow={([name, field]) => {
        const { type, path } =
          typeof field === "string" ? { type: field, path: undefined } : field;
        return (
          <>
            <TextInput
              flex={1}
              value={name}
              aria-label={t`Field name`}
              disabled
            />
            <TextInput
              flex={1}
              value={path ?? ""}
              placeholder={name}
              aria-label={t`Field path`}
              disabled
            />
            <Select
              w="10rem"
              data={getResultTypeOptions()}
              value={type}
              aria-label={t`Field type`}
              disabled
            />
          </>
        );
      }}
      renderBelowRow={([, field]) =>
        typeof field !== "string" &&
        field.type === "enum" && (
          <TagsInput
            value={field.values}
            aria-label={t`Field values`}
            disabled
          />
        )
      }
    />
  );
}
