import {
  mockGetBoundingClientRect,
  renderWithProviders,
  screen,
  within,
} from "__support__/ui";
import type {
  ActionTestResult,
  HttpActionDefinition,
} from "metabase-types/api";
import {
  MOCK_HTTP_SERVICE_ENTITY_ID,
  createMockActionTestResult,
  createMockHttpAction,
} from "metabase-types/api/mocks";

import { HttpResponseEditor } from "./HttpResponseEditor";

const LOOKUP_DEAL: HttpActionDefinition = {
  service: MOCK_HTTP_SERVICE_ENTITY_ID,
  request: { method: "GET", path: "/deals/{{params.deal_id}}" },
  response: { result: { id: "string" } },
};

type SetupOpts = {
  /** The action's own cache: a TTL, or `false` for none. */
  ownCache?: number | false;
  /** The TTL of the service's cache; none when undefined. */
  serviceTtlSeconds?: number;
  testRun?: ActionTestResult;
};

function setup({ ownCache, serviceTtlSeconds, testRun }: SetupOpts = {}) {
  const cache =
    typeof ownCache === "number" ? { ttl_seconds: ownCache } : ownCache;
  const definition: HttpActionDefinition = {
    ...LOOKUP_DEAL,
    response: {
      ...LOOKUP_DEAL.response,
      ...(cache !== undefined ? { cache } : {}),
    },
  };
  mockGetBoundingClientRect({ width: 1000, height: 1000 });
  renderWithProviders(
    <HttpResponseEditor
      response={definition.response}
      inherited={
        serviceTtlSeconds !== undefined
          ? { cache: { ttl_seconds: serviceTtlSeconds } }
          : null
      }
      testRun={testRun}
      actionCache={{
        action: createMockHttpAction({ id: 1, http_action: definition }),
        mayWrite: false,
      }}
    />,
  );
}

function getCacheRegion() {
  return screen.getByRole("region", { name: "Cache" });
}

function getCacheInput() {
  return within(getCacheRegion()).getByRole("textbox", {
    name: "Reuse a successful result for",
  });
}

describe("HttpResponseEditor cache", () => {
  it("has no row for an action of a service that doesn't cache", () => {
    setup();

    expect(
      screen.queryByRole("region", { name: "Cache" }),
    ).not.toBeInTheDocument();
  });

  it("shows the service's seconds, and the action's own lower ones", () => {
    setup({ serviceTtlSeconds: 300, ownCache: 60 });

    expect(getCacheInput()).toHaveValue("60");
    expect(getCacheInput()).toHaveAttribute("placeholder", "300");
    expect(
      within(getCacheRegion()).getByText(/from the service/),
    ).toBeInTheDocument();
    expect(
      within(getCacheRegion()).getByRole("button", { name: "Clear cache" }),
    ).toBeEnabled();
  });

  it("shows an action that doesn't cache, with nothing to clear", () => {
    setup({ serviceTtlSeconds: 300, ownCache: false });

    expect(
      within(getCacheRegion()).getByRole("switch", { name: "Don't cache" }),
    ).toBeChecked();
    expect(
      within(getCacheRegion()).queryByRole("button", { name: "Clear cache" }),
    ).not.toBeInTheDocument();
  });

  it("notes a Cache-Control of the last test response that the cache overrides", () => {
    setup({
      serviceTtlSeconds: 300,
      testRun: createMockActionTestResult({
        response: {
          status: 200,
          headers: { "Cache-Control": "no-store" },
          body: {},
          content_type: "application/json",
          truncated: false,
        },
      }),
    });

    expect(
      within(getCacheRegion()).getByText(
        "The last test response says Cache-Control: no-store. The setting here overrides it.",
      ),
    ).toBeInTheDocument();
  });
});
