import { type ReactNode, useMemo } from "react";
import { c, t } from "ttag";
import _ from "underscore";

import { skipToken } from "metabase/api";
import { Link } from "metabase/common/components/Link";
import {
  Alert,
  Badge,
  Card,
  Code,
  Flex,
  Group,
  Icon,
  NumberInput,
  Select,
  Stack,
  Text,
  TextInput,
} from "metabase/ui";
import * as Urls from "metabase/urls";
import {
  useListHttpRequestSecretsQuery,
  useListHttpRequestVariablesQuery,
} from "metabase-enterprise/api";
import type {
  HttpActionRequest,
  HttpRequestMethod,
  HttpService,
} from "metabase-types/api";

import {
  DEFAULT_TIMEOUT_MS,
  HTTP_SERVICE_ICON_NAME,
  NUMBER_INPUT_WIDTH,
  getVariableDefaults,
  scanPlaceholders,
  scanRequestPlaceholders,
} from "../../utils";
import { FormSection } from "../HttpActionForm";
import {
  HttpRequestValueStatusBadge,
  getSetNames,
} from "../HttpRequestValueTable";

import { HttpRequestBodyEditor } from "./HttpRequestBodyEditor";
import { HttpRequestEntryList } from "./HttpRequestEntryList";

const HTTP_REQUEST_METHODS: HttpRequestMethod[] = [
  "GET",
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
];

type HttpRequestEditorProps = {
  /** The action's part of the request. */
  request: HttpActionRequest;
  /** The service the action calls; undefined when it's missing. */
  service: HttpService | undefined;
};

/**
 * The action's part of `request`, after what its service gives: the service's URL before the path, and its headers
 * before the action's.
 */
export function HttpRequestEditor({
  request,
  service,
}: HttpRequestEditorProps) {
  const serviceId = service?.id;
  const { data: secretList } = useListHttpRequestSecretsQuery(
    serviceId ?? skipToken,
  );
  const { data: variableList } = useListHttpRequestVariablesQuery(
    serviceId ?? skipToken,
  );
  const replacedHeaderNames = useMemo(
    () =>
      new Set(
        Object.keys(request.headers ?? {}).map((name) => name.toLowerCase()),
      ),
    [request.headers],
  );
  const usedNames = useMemo(() => {
    const actionNames = scanRequestPlaceholders(request);
    const serviceNames = scanPlaceholders([
      service?.request.url ?? "",
      ...Object.entries(service?.request.headers ?? {})
        .filter(([name]) => !replacedHeaderNames.has(name.toLowerCase()))
        .map(([, value]) => value),
    ]);
    return {
      secrets: _.union(serviceNames.secrets, actionNames.secrets),
      variables: _.union(serviceNames.variables, actionNames.variables),
    };
  }, [request, service, replacedHeaderNames]);
  const variableDefaults = useMemo(
    () => (service !== undefined ? getVariableDefaults(service) : new Map()),
    [service],
  );
  const setSecretNames = getSetNames(secretList);
  const setVariableNames = getSetNames(variableList);

  return (
    <Stack gap="2.5rem" data-testid="http-request-editor">
      <ServiceSection service={service} />
      <FormSection
        label={t`Request`}
        description={t`Sent from the server, not the browser, to the service's URL followed by the path.`}
      >
        <Group gap="sm" wrap="nowrap" align="flex-start">
          <Select
            w="8rem"
            data={HTTP_REQUEST_METHODS}
            value={request.method}
            aria-label={t`Method`}
            disabled
          />
          {service !== undefined && (
            <Code
              py="sm"
              style={{ whiteSpace: "nowrap" }}
              aria-label={t`The service's URL`}
            >
              {service.request.url}
            </Code>
          )}
          <TextInput
            flex={1}
            value={request.path ?? ""}
            aria-label={t`Path`}
            disabled
          />
        </Group>
      </FormSection>
      <FormSection label={t`Query parameters`}>
        <HttpRequestEntryList
          entries={request.query}
          nameLabel={t`Query parameter name`}
          valueLabel={t`Query parameter value`}
          emptyMessage={t`No query parameters`}
        />
      </FormSection>
      <FormSection
        label={t`Headers`}
        description={t`Sent after the service's. A header of the same name replaces the service's.`}
      >
        <ServiceHeaders
          headers={service?.request.headers ?? {}}
          replacedNames={replacedHeaderNames}
        />
        <HttpRequestEntryList
          entries={request.headers}
          nameLabel={t`Header name`}
          valueLabel={t`Header value`}
          emptyMessage={t`No headers of its own`}
        />
      </FormSection>
      <HttpRequestBodyEditor method={request.method} body={request.body} />
      <FormSection
        label={t`Timeout`}
        description={t`How long to wait for the response, in milliseconds, up to 30,000. Without one, the service's.`}
      >
        <NumberInput
          maw={NUMBER_INPUT_WIDTH}
          value={request.timeout_ms ?? ""}
          placeholder={String(
            service?.request.timeout_ms ?? DEFAULT_TIMEOUT_MS,
          )}
          aria-label={t`Timeout`}
          disabled
        />
      </FormSection>
      {service !== undefined && (
        <>
          <UsedNamesSection
            label={t`Secrets`}
            description={c(
              "{0} is a link to the service's Secrets tab that reads 'its Secrets tab'",
            )
              .jt`The secrets the request uses, as {{secrets.name}} in a header, with the service's. Their values are set on the service's page, on ${(
              <Link
                key="secrets"
                to={Urls.dataStudioServiceSecrets(service.id)}
                variant="brand"
              >
                {t`its Secrets tab`}
              </Link>
            )}.`}
            emptyMessage={t`No secrets`}
            names={usedNames.secrets}
            isSet={(name) => setSecretNames?.has(name)}
          />
          <UsedNamesSection
            label={t`Variables`}
            description={c(
              "{0} is a link to the service's Variables tab that reads 'its Variables tab'",
            )
              .jt`The variables the request uses, as {{variables.name}}, with the service's. Their values are set on the service's page, on ${(
              <Link
                key="variables"
                to={Urls.dataStudioServiceVariables(service.id)}
                variant="brand"
              >
                {t`its Variables tab`}
              </Link>
            )}.`}
            emptyMessage={t`No variables`}
            names={usedNames.variables}
            isSet={(name) =>
              setVariableNames === undefined
                ? undefined
                : setVariableNames.has(name) || variableDefaults.has(name)
            }
          />
        </>
      )}
    </Stack>
  );
}

function ServiceSection({ service }: { service: HttpService | undefined }) {
  if (service === undefined) {
    return (
      <Alert color="error" icon={<Icon name="warning" />} flex="none">
        {t`This action's service is missing, so it can't run.`}
      </Alert>
    );
  }
  return (
    <FormSection label={t`Service`}>
      <Card withBorder shadow="none" p="md" maw="32rem">
        <Group gap="md" wrap="nowrap">
          <Icon name={HTTP_SERVICE_ICON_NAME} size={24} />
          <Stack gap={0} miw={0}>
            <Link to={Urls.dataStudioService(service.id)} variant="brand">
              {service.name}
            </Link>
            {service.description !== null &&
              service.description !== undefined && (
                <Text c="text-secondary">{service.description}</Text>
              )}
          </Stack>
        </Group>
      </Card>
    </FormSection>
  );
}

type ServiceHeadersProps = {
  headers: Record<string, string>;
  /** The names of the action's headers, lowercased. */
  replacedNames: ReadonlySet<string>;
};

/** The service's headers, each marked when a header of the action replaces it. */
function ServiceHeaders({ headers, replacedNames }: ServiceHeadersProps) {
  const entries = Object.entries(headers);
  if (entries.length === 0) {
    return null;
  }
  return (
    <Stack gap="xs" component="ul" aria-label={t`The service's headers`}>
      {entries.map(([name, value]) => (
        <Group key={name} component="li" gap="sm" wrap="nowrap">
          <Code>{`${name}: ${value}`}</Code>
          <Badge variant="light" color="neutral">
            {replacedNames.has(name.toLowerCase())
              ? t`Replaced by the action's`
              : t`From the service`}
          </Badge>
        </Group>
      ))}
    </Stack>
  );
}

type UsedNamesSectionProps = {
  label: string;
  description: ReactNode;
  emptyMessage: string;
  names: string[];
  /** Whether a name has a value on this instance; undefined while that loads. */
  isSet: (name: string) => boolean | undefined;
};

function UsedNamesSection({
  label,
  description,
  emptyMessage,
  names,
  isSet,
}: UsedNamesSectionProps) {
  return (
    <FormSection label={label} description={description}>
      {names.length > 0 ? (
        <Flex component="ul" gap="sm" wrap="wrap" aria-label={label}>
          {names.map((name) => {
            const set = isSet(name);
            return (
              <Group
                key={name}
                component="li"
                aria-label={name}
                gap="xs"
                wrap="nowrap"
                px="sm"
                py="xs"
                bd="1px solid var(--mb-color-border-neutral)"
                bdrs="xl"
              >
                <Text fw="bold">{name}</Text>
                {set !== undefined && (
                  <HttpRequestValueStatusBadge isSet={set} />
                )}
              </Group>
            );
          })}
        </Flex>
      ) : (
        <Text c="text-secondary">{emptyMessage}</Text>
      )}
    </FormSection>
  );
}
