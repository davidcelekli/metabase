import { t } from "ttag";

import { LoadingAndErrorWrapper } from "metabase/common/components/LoadingAndErrorWrapper";
import { Center } from "metabase/ui";
import {
  useGetHttpActionQuery,
  useListHttpServicesQuery,
} from "metabase-enterprise/api";
import type { WritebackActionId } from "metabase-types/api";

import { HttpRequestActionPage } from "./HttpRequestActionPage";

type HttpActionPageProps = {
  actionId: WritebackActionId;
  /** The URL's `:tab` segment. */
  tab: string | undefined;
};

/** The page of the HTTP action with `actionId`, with the service it calls, or none when that one is missing. */
export function HttpActionPage({ actionId, tab }: HttpActionPageProps) {
  const {
    currentData: action,
    isFetching,
    error,
  } = useGetHttpActionQuery({ id: actionId });
  const servicesQuery = useListHttpServicesQuery();
  const isLoading =
    (action === undefined && isFetching) || servicesQuery.isLoading;
  const loadingError = error ?? servicesQuery.error;

  if (isLoading || loadingError !== undefined) {
    return (
      <Center h="100%">
        <LoadingAndErrorWrapper loading={isLoading} error={loadingError} />
      </Center>
    );
  }

  // the endpoint serves every type of action, and the id may name one that isn't an HTTP action
  if (action?.type !== "http_action") {
    return (
      <Center h="100%">
        <LoadingAndErrorWrapper error={t`HTTP action not found.`} />
      </Center>
    );
  }
  return (
    <HttpRequestActionPage
      key={action.id}
      action={action}
      service={servicesQuery.data?.find(
        (service) => service.entity_id === action.http_action.service,
      )}
      tabSegment={tab}
    />
  );
}
