import { t } from "ttag";

import { Alert, Card, Icon, Stack, Text } from "metabase/ui";
import type { HttpActionFailureCondition } from "metabase-types/api";

import {
  GRAPHQL_DEFAULT_FAILURE_WHEN,
  getFailureConditionLabel,
} from "../../utils";
import { FormSection } from "../HttpActionForm";

type HttpFailureWhenSectionProps = {
  /** The conditions the action or the service sets itself; undefined while it sets none. */
  failureWhen: readonly HttpActionFailureCondition[] | undefined;
  /** The service's conditions, which an action uses until it sets its own. */
  inherited: readonly HttpActionFailureCondition[] | undefined;
  isGraphqlBody: boolean;
};

/**
 * The conditions that fail a success status. Without any of the action's own, the service's apply, else a GraphQL
 * body's default; an empty list of its own replaces them with none.
 */
export function HttpFailureWhenSection({
  failureWhen,
  inherited,
  isGraphqlBody,
}: HttpFailureWhenSectionProps) {
  const defaults = getDefaultConditions(inherited, isGraphqlBody);
  const conditions = failureWhen ?? defaults?.conditions ?? [];

  return (
    <FormSection
      label={t`Failure when`}
      description={getFailureWhenDescription(isGraphqlBody)}
    >
      <Stack gap="xs">
        {failureWhen === undefined && defaults !== undefined && (
          <Text c="text-secondary">{defaults.note}</Text>
        )}
        {conditions.length > 0 ? (
          <Card p="md" shadow="none" withBorder>
            <Stack gap="xs">
              {conditions.map((condition, index) => (
                <Text key={index}>{getFailureConditionLabel(condition)}</Text>
              ))}
            </Stack>
          </Card>
        ) : (
          <Text c="text-secondary">
            {isGraphqlBody
              ? t`No conditions, not even the GraphQL default. Only the status decides.`
              : t`No conditions. Only the status decides.`}
          </Text>
        )}
      </Stack>
      {isGraphqlBody && failureWhen?.length === 0 && (
        <Alert color="warning" icon={<Icon name="warning" />}>
          {t`A response with errors counts as a success.`}
        </Alert>
      )}
    </FormSection>
  );
}

/** The conditions an action uses while it sets none of its own, and what says where they come from. */
function getDefaultConditions(
  inherited: readonly HttpActionFailureCondition[] | undefined,
  isGraphqlBody: boolean,
) {
  if (inherited !== undefined) {
    return {
      note: t`From the service, while the action has no conditions of its own:`,
      conditions: inherited,
    };
  }
  if (isGraphqlBody) {
    return {
      note: t`The GraphQL default, while the action has no conditions of its own:`,
      conditions: GRAPHQL_DEFAULT_FAILURE_WHEN,
    };
  }
  return undefined;
}

function getFailureWhenDescription(isGraphqlBody: boolean): string {
  const description = t`A success status still fails when one of these matches.`;
  if (!isGraphqlBody) {
    return description;
  }
  return [
    description,
    t`For a GraphQL body, a response with errors fails by default. Conditions of the action's own replace the default, so they drop the errors check unless they list it.`,
  ].join(" ");
}
