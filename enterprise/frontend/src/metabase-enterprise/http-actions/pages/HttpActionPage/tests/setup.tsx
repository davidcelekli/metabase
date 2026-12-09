import userEvent from "@testing-library/user-event";
import { useContext } from "react";

import {
  setupCollectionByIdEndpoint,
  setupHttpRequestItemsEndpoints,
  setupHttpServicesEndpoints,
} from "__support__/server-mocks";
import { createMockState } from "__support__/state";
import {
  mockGetBoundingClientRect,
  renderWithProviders,
  within,
} from "__support__/ui";
import { ROOT_COLLECTION } from "metabase/common/collections/constants";
import { getDataStudioActionRoutes } from "metabase/data-studio/actions/routes";
import { PLUGIN_DATA_APPS, PLUGIN_DEPENDENCIES } from "metabase/plugins";
import { Outlet, Route } from "metabase/router";
import type {
  Collection,
  HttpRequestSecret,
  HttpRequestVariable,
  HttpService,
} from "metabase-types/api";
import { createMockCollection, createMockUser } from "metabase-types/api/mocks";

import { HttpActionPage } from "../HttpActionPage";

export type SetupHttpActionPageOpts = {
  initialRoute: string;
  /** The services; the secrets and variables are those of the service with id 1. */
  services: HttpService[];
  secrets?: HttpRequestSecret[];
  variables?: HttpRequestVariable[];
  /** Turns the dependencies plugin on, with the stub of [[setupDependencyGraphStub]] as the graph. */
  hasDependencies?: boolean;
  /** The Data actions folders the actions are in, besides the root. */
  collections?: Collection[];
};

function DependencyGraphPageStub() {
  const { baseUrl, defaultEntry } = useContext(
    PLUGIN_DEPENDENCIES.DependencyGraphPageContext,
  );
  return (
    <div data-testid="dependency-graph">
      {`The graph of ${defaultEntry?.type} ${defaultEntry?.id} at ${baseUrl}`}
    </div>
  );
}

/**
 * Turns the dependencies plugin on, with a stub of the graph page that says where the graph starts and the URL it
 * navigates under; `reinitialize` turns it off.
 */
export function setupDependencyGraphStub() {
  PLUGIN_DEPENDENCIES.isEnabled = true;
  PLUGIN_DEPENDENCIES.DependencyGraphPage = DependencyGraphPageStub;
}

/**
 * Renders the Data actions routes, with the HTTP action page the data apps plugin adds, for an admin, with every
 * endpoint the action page calls but the actions' own.
 */
export function setupHttpActionPage({
  initialRoute,
  services,
  secrets = [],
  variables = [],
  hasDependencies = false,
  collections = [],
}: SetupHttpActionPageOpts) {
  mockGetBoundingClientRect({ width: 1000, height: 1000 });
  setupCollectionByIdEndpoint({
    collections: [createMockCollection(ROOT_COLLECTION), ...collections],
  });
  setupHttpServicesEndpoints(services);
  setupHttpRequestItemsEndpoints(1, "secret", secrets);
  setupHttpRequestItemsEndpoints(1, "variable", variables);
  const state = createMockState({
    currentUser: createMockUser({ is_superuser: true }),
  });

  if (hasDependencies) {
    setupDependencyGraphStub();
  }
  PLUGIN_DATA_APPS.HttpActionPage = HttpActionPage;

  const { router } = renderWithProviders(
    <Route path="/data-studio">{getDataStudioActionRoutes(Outlet)}</Route>,
    {
      withRouter: true,
      withUndos: true,
      initialRoute,
      storeInitialState: state,
    },
  );

  return { router };
}

/** Clicks the one button in `container` with the accessible name `name`; fails when there is none or more than one. */
export async function clickButton(
  container: HTMLElement,
  name: string | RegExp,
) {
  await userEvent.click(within(container).getByRole("button", { name }));
}
