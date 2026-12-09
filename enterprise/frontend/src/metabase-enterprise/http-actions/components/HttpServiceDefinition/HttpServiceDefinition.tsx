import type { ReactNode } from "react";
import { t } from "ttag";

import {
  Group,
  NumberInput,
  Stack,
  Switch,
  TagsInput,
  Text,
  TextInput,
} from "metabase/ui";
import type {
  HttpService,
  HttpServiceSecretDetail,
  HttpServiceVariableDetail,
} from "metabase-types/api";

import {
  DEFAULT_TIMEOUT_MS,
  NUMBER_INPUT_WIDTH,
  SHORT_INPUT_WIDTH,
} from "../../utils";
import { FormSection, RowList } from "../HttpActionForm";
import { HttpRequestEntryList } from "../HttpRequestEditor";
import { HttpResponseEditor } from "../HttpResponseEditor";
import { IdentitySetupMessage, useIdentitySetup } from "../IdentitySetup";
import { IdentityTrustAlert } from "../IdentityTrustAlert";

type HttpServiceDefinitionProps = {
  service: HttpService;
};

/**
 * The definition of `service`: the part of the request every action of it sends, the details of its secrets and
 * variables, and how its actions read the response.
 */
export function HttpServiceDefinition({ service }: HttpServiceDefinitionProps) {
  const { request } = service;

  return (
    <Stack gap="2.5rem" data-testid="http-service-definition">
      <FormSection label={t`Description`}>
        <TextInput
          maw={SHORT_INPUT_WIDTH}
          value={service.description ?? ""}
          aria-label={t`Description`}
          disabled
        />
      </FormSection>
      <FormSection
        label={t`URL`}
        description={t`The root of every action's URL: each action adds its path after it. The scheme and host must be literal or come from a variable.`}
      >
        <TextInput value={request.url} aria-label={t`Service URL`} disabled />
      </FormSection>
      <FormSection
        label={t`Headers`}
        description={t`Sent by every action, before its own. An action's header of the same name replaces one of these.`}
      >
        <HttpRequestEntryList
          entries={request.headers}
          nameLabel={t`Header name`}
          valueLabel={t`Header value`}
          emptyMessage={t`No headers`}
        />
      </FormSection>
      <FormSection
        label={t`Timeout`}
        description={t`How long to wait for the response, in milliseconds: 10,000 by default, up to 30,000. An action can set its own.`}
      >
        <NumberInput
          maw={NUMBER_INPUT_WIDTH}
          value={request.timeout_ms ?? ""}
          placeholder={String(DEFAULT_TIMEOUT_MS)}
          aria-label={t`Timeout`}
          disabled
        />
      </FormSection>
      <IdentitySection isOn={request.sign_identity === true} />
      <FormSection
        label={t`Secrets`}
        description={t`Details of the secrets the service or its actions use, as {{secrets.name}}: what each is, and the origins the form that sets it starts with. Their values are set on the Secrets tab.`}
      >
        <DetailRowList
          rows={service.secrets ?? []}
          emptyMessage={t`No secret details`}
          thirdLabel={t`Allowed origins`}
          renderThird={(secret) => (
            <TagsInput
              flex={1}
              value={secret.allowed_hosts ?? []}
              aria-label={t`Allowed origins`}
              disabled
            />
          )}
        />
      </FormSection>
      <FormSection
        label={t`Variables`}
        description={t`Details of the variables the service or its actions use, as {{variables.name}}: what each is, and the default the actions use while it isn't set. Their values are set on the Variables tab.`}
      >
        <DetailRowList
          rows={service.variables ?? []}
          emptyMessage={t`No variable details`}
          thirdLabel={t`Default`}
          renderThird={(variable) => (
            <TextInput
              flex={1}
              value={variable.default ?? ""}
              aria-label={t`Default`}
              disabled
            />
          )}
        />
      </FormSection>
      <HttpResponseEditor response={service.response} />
    </Stack>
  );
}

type DetailRowListProps<
  Row extends HttpServiceSecretDetail | HttpServiceVariableDetail,
> = {
  rows: readonly Row[];
  emptyMessage: string;
  thirdLabel: string;
  /** The input of the field its kind adds. */
  renderThird: (row: Row) => ReactNode;
};

/** Rows of a secret's or a variable's name, description, and the field its kind adds. */
function DetailRowList<
  Row extends HttpServiceSecretDetail | HttpServiceVariableDetail,
>({ rows, emptyMessage, thirdLabel, renderThird }: DetailRowListProps<Row>) {
  return (
    <RowList
      rows={rows}
      emptyMessage={emptyMessage}
      header={
        <Group gap="sm" wrap="nowrap">
          <Text flex={1} fw="bold">{t`Name`}</Text>
          <Text flex={1} fw="bold">{t`Description`}</Text>
          <Text flex={1} fw="bold">
            {thirdLabel}
          </Text>
        </Group>
      }
      renderRow={(row) => (
        <>
          <TextInput flex={1} value={row.name} aria-label={t`Name`} disabled />
          <TextInput
            flex={1}
            value={row.description ?? ""}
            aria-label={t`Description`}
            disabled
          />
          {renderThird(row)}
        </>
      )}
    />
  );
}

type IdentitySectionProps = {
  isOn: boolean;
};

/**
 * Whether every action's request sends the user's identity and, while it does, what keeps this instance from signing
 * it.
 */
function IdentitySection({ isOn }: IdentitySectionProps) {
  const setup = useIdentitySetup();
  return (
    <FormSection label={t`Identity`}>
      <Switch
        checked={isOn}
        label={t`Send the user's identity`}
        // eslint-disable-next-line metabase/no-literal-metabase-strings -- HTTP header name
        description={t`Adds an X-Metabase-Identity header to every action's request: a token that says who the user is, signed with the JWT SSO secret.`}
        disabled
      />
      {isOn && setup !== undefined && <IdentitySetupMessage setup={setup} />}
      {isOn && <IdentityTrustAlert />}
    </FormSection>
  );
}
