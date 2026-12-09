import { t } from "ttag";

import { Group, NumberInput, Stack, Switch, Text } from "metabase/ui";
import { formatDuration } from "metabase/utils/formatting";
import type {
  ActionTestResult,
  HttpAction,
  HttpActionCache,
  HttpActionOwnResponse,
} from "metabase-types/api";

import { MAX_CACHE_TTL_SECONDS, NUMBER_INPUT_WIDTH } from "../../utils";
import { HttpActionCacheClearButton } from "../HttpActionCache";
import { FormSection } from "../HttpActionForm";

import { getOverriddenCacheDirective } from "./utils";

type HttpCacheSectionProps = {
  /** How long the service keeps a result; undefined while it doesn't cache. */
  ttlSeconds: number | undefined;
};

/** How long a service keeps a successful result of its actions, which each action can lower or turn off. */
export function HttpCacheSection({ ttlSeconds }: HttpCacheSectionProps) {
  return (
    <FormSection
      label={t`Cache`}
      description={[
        t`Reuse a successful result of its actions for this many seconds, up to ${MAX_CACHE_TTL_SECONDS}. Empty doesn't cache. An action can lower it, or turn it off.`,
        t`It's for a service whose calls only read. Every viewer shares a result, unless the request names the user or sends their identity, which keeps one per viewer.`,
        t`So a shared result tells a viewer that someone read the same parameters within that time. To keep that private, send the user's identity or use {{user.id}}.`,
      ].join(" ")}
    >
      <Group gap="sm" wrap="nowrap">
        <NumberInput
          maw={NUMBER_INPUT_WIDTH}
          value={ttlSeconds ?? ""}
          placeholder={t`Off`}
          aria-label={t`Reuse a successful result for`}
          disabled
        />
        <Text>{t`seconds`}</Text>
      </Group>
    </FormSection>
  );
}

type HttpActionCacheSectionProps = {
  /** The action's own cache: `false` keeps no result, and a TTL lowers the service's. */
  cache: HttpActionOwnResponse["cache"];
  serviceCache: HttpActionCache;
  /** The saved action, whose cache can be cleared while it keeps results. */
  action: HttpAction;
  /** Whether the request may write, which a cache would then skip. */
  mayWrite: boolean;
  /** The last test that ran, whose `Cache-Control` the row notes when the setting overrides it. */
  testRun: ActionTestResult | undefined;
};

/** The cache of an action of a service that caches, which the action can only lower or turn off. */
export function HttpActionCacheSection({
  cache,
  serviceCache,
  action,
  mayWrite,
  testRun,
}: HttpActionCacheSectionProps) {
  const isOff = cache === false;
  const ownTtlSeconds = isOff ? undefined : cache?.ttl_seconds;
  const ttlSeconds = isOff
    ? undefined
    : Math.min(ownTtlSeconds ?? Infinity, serviceCache.ttl_seconds);
  const serviceDuration = formatDuration(serviceCache.ttl_seconds, {
    duration_unit: "second",
    duration_style: "narrow",
  });
  const overriddenDirective =
    ttlSeconds !== undefined
      ? getOverriddenCacheDirective(testRun, ttlSeconds)
      : undefined;

  return (
    <FormSection
      label={t`Cache`}
      description={t`How long a successful result is reused, in seconds. The action can only lower the service's, or turn it off. Every viewer shares a result, unless the request names the user or sends their identity.`}
    >
      <Stack gap="md">
        <Group gap="md">
          <Group gap="sm" wrap="nowrap">
            <NumberInput
              maw={NUMBER_INPUT_WIDTH}
              value={ownTtlSeconds ?? ""}
              placeholder={String(serviceCache.ttl_seconds)}
              aria-label={t`Reuse a successful result for`}
              disabled
            />
            <Text>{t`seconds`}</Text>
          </Group>
          <Text c="text-secondary">{t`${serviceDuration}, from the service`}</Text>
          {!isOff && (
            <HttpActionCacheClearButton
              actionId={action.id}
              invalidatedAt={action.cache_invalidated_at}
            />
          )}
        </Group>
        <Switch label={t`Don't cache`} checked={isOff} disabled />
        {mayWrite && !isOff && (
          <Text c="text-secondary">{t`Only cache a request that reads, such as a GraphQL query.`}</Text>
        )}
        {overriddenDirective !== undefined && (
          <Text c="text-secondary">
            {t`The last test response says Cache-Control: ${overriddenDirective}. The setting here overrides it.`}
          </Text>
        )}
      </Stack>
    </FormSection>
  );
}
