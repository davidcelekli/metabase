import userEvent from "@testing-library/user-event";
import fetchMock from "fetch-mock";

import {
  getRouteRequestBodies,
  setupHttpActionsEndpoints,
  setupTestActionEndpoint,
} from "__support__/server-mocks";
import { screen, waitFor, within } from "__support__/ui";
import { reinitialize } from "metabase/plugins";
import type { HttpAction } from "metabase-types/api";
import {
  MOCK_HTTP_SERVICE_ENTITY_ID,
  createMockActionTestResult,
  createMockCollection,
  createMockHttpAction,
  createMockHttpService,
} from "metabase-types/api/mocks";

import {
  type SetupHttpActionPageOpts,
  clickButton,
  setupHttpActionPage,
} from "./tests/setup";

const CRM_SERVICE = createMockHttpService({
  id: 1,
  request: {
    url: "{{variables.crm_base_url}}/api",
    headers: { Authorization: "Bearer {{secrets.crm_api_token}}" },
  },
  response: { error_message: "errors[0].message" },
});

const CACHING_SERVICE = createMockHttpService({
  ...CRM_SERVICE,
  response: { ...CRM_SERVICE.response, cache: { ttl_seconds: 300 } },
});

const REQUEST_DISCOUNT = createMockHttpAction({
  id: 1,
  name: "requestDiscount",
  http_action: {
    service: MOCK_HTTP_SERVICE_ENTITY_ID,
    parameters: [
      { slug: "deal_id", type: "integer", required: true },
      { slug: "legacy", type: "string" },
    ],
    request: {
      method: "POST",
      path: "/deals/{{params.deal_id}}",
      headers: { "X-Source": "metabase" },
      body: { type: "json", content: { source: "metabase" } },
    },
    response: {
      result: { request_id: { path: "data.id", type: "string" } },
    },
  },
});

const TEAM_QUERY = "query Team($id: String!) {\n  team(id: $id) { name }\n}";

const TEAM_NAME = createMockHttpAction({
  id: REQUEST_DISCOUNT.id,
  name: "teamName",
  http_action: {
    service: MOCK_HTTP_SERVICE_ENTITY_ID,
    request: {
      method: "POST",
      path: "/graphql",
      body: {
        type: "graphql",
        query: TEAM_QUERY,
        variables: { id: "{{params.team_id}}" },
      },
    },
    response: {
      result: { name: { path: "data.team.name", type: "string" } },
    },
  },
});

type SetupOpts = Partial<SetupHttpActionPageOpts> & {
  action?: HttpAction;
};

function setup({
  action = REQUEST_DISCOUNT,
  initialRoute = `/data-studio/actions/${action.id}`,
  services = [CRM_SERVICE],
  ...opts
}: SetupOpts = {}) {
  setupHttpActionsEndpoints([action]);
  return setupHttpActionPage({ initialRoute, services, ...opts });
}

function getTextInputs() {
  const inputs = screen.getAllByRole("textbox");
  expect(inputs.length).toBeGreaterThan(0);
  return inputs;
}

async function sendTest() {
  await userEvent.type(
    await screen.findByRole("textbox", { name: /Deal/ }),
    "5",
  );
  await userEvent.click(screen.getByRole("button", { name: /Send/ }));
}

describe("HttpActionPage", () => {
  afterEach(() => {
    reinitialize();
  });

  describe("header", () => {
    it("shows the repository banner", async () => {
      setup();

      expect(
        await screen.findByText(
          "This HTTP action is defined in the synced repository. Change it there.",
        ),
      ).toBeInTheDocument();
    });

    it("offers no save, move or archive", async () => {
      setup();

      const header = await screen.findByTestId("http-action-header");
      // the breadcrumb and the title
      expect(within(header).getAllByText("requestDiscount")).toHaveLength(2);
      expect(within(header).queryByRole("textbox")).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Save" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Action options" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("definition", () => {
    it("renders the saved definition with no editable field", async () => {
      const action = createMockHttpAction({
        ...TEAM_NAME,
        http_action: {
          ...TEAM_NAME.http_action,
          response: { failure_when: [{ path: "ok", equals: false }] },
        },
      });
      setup({ action });

      expect(await screen.findByLabelText("Path")).toHaveValue("/graphql");
      expect(screen.getByLabelText("Method")).toBeDisabled();
      expect(screen.getByLabelText("Body type")).toBeDisabled();
      expect(screen.getByLabelText("GraphQL query")).toBeDisabled();
      expect(screen.getByLabelText("GraphQL query")).toHaveTextContent(
        "query Team($id: String!) {",
      );
      expect(screen.getByLabelText("GraphQL variables")).toBeDisabled();
      getTextInputs().forEach((input) => expect(input).toBeDisabled());
      expect(
        screen.queryByRole("button", { name: /Add header/ }),
      ).not.toBeInTheDocument();

      await userEvent.click(screen.getByRole("tab", { name: "Parameters" }));
      getTextInputs().forEach((input) => expect(input).toBeDisabled());
      screen
        .getAllByRole("switch")
        .forEach((input) => expect(input).toBeDisabled());

      await userEvent.click(screen.getByRole("tab", { name: "Response" }));
      getTextInputs().forEach((input) => expect(input).toBeDisabled());
      expect(
        screen.queryByRole("button", { name: /Add field/ }),
      ).not.toBeInTheDocument();
      const failureWhen = screen.getByRole("region", { name: "Failure when" });
      expect(within(failureWhen).getByText("ok equals false")).toBeVisible();
      expect(
        within(failureWhen).queryByRole("textbox"),
      ).not.toBeInTheDocument();
      expect(within(failureWhen).queryAllByRole("button")).toHaveLength(0);
    });

    it("shows the query parameters, headers, body, timeout and result fields it sets", async () => {
      setup({
        action: createMockHttpAction({
          ...REQUEST_DISCOUNT,
          http_action: {
            ...REQUEST_DISCOUNT.http_action,
            request: {
              ...REQUEST_DISCOUNT.http_action.request,
              query: { source: "{{params.source}}" },
              body: { type: "form", content: { note: "{{params.note}}" } },
              timeout_ms: 5000,
            },
          },
        }),
      });

      expect(await screen.findByLabelText("Query parameter name")).toHaveValue(
        "source",
      );
      expect(screen.getByLabelText("Query parameter value")).toHaveValue(
        "{{params.source}}",
      );
      expect(screen.getByLabelText("Header name")).toHaveValue("X-Source");
      expect(screen.getByLabelText("Header value")).toHaveValue("metabase");
      expect(screen.getByLabelText("Form field name")).toHaveValue("note");
      expect(screen.getByLabelText("Form field value")).toHaveValue(
        "{{params.note}}",
      );
      expect(screen.getByRole("textbox", { name: "Timeout" })).toHaveValue(
        "5000",
      );

      await userEvent.click(screen.getByRole("tab", { name: "Response" }));
      expect(await screen.findByLabelText("Field name")).toHaveValue(
        "request_id",
      );
      expect(screen.getByLabelText("Field path")).toHaveValue("data.id");
      expect(screen.getByLabelText("Field type")).toHaveValue("String");
    });

    it("links the service's Secrets and Variables tabs, where their values are set", async () => {
      setup();

      const secrets = await screen.findByRole("region", { name: "Secrets" });
      expect(
        within(secrets).getByRole("link", { name: "its Secrets tab" }),
      ).toHaveAttribute("href", "/data-studio/services/1/secrets");
      expect(
        within(screen.getByRole("region", { name: "Variables" })).getByRole(
          "link",
          { name: "its Variables tab" },
        ),
      ).toHaveAttribute("href", "/data-studio/services/1/variables");
      expect(
        within(secrets).getByRole("listitem", { name: "crm_api_token" }),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("region", { name: "Variables" })).getByRole(
          "listitem",
          { name: "crm_base_url" },
        ),
      ).toBeInTheDocument();
    });

    it("shows its service, the service's URL before the path, and the service's headers", async () => {
      setup();

      const service = await screen.findByRole("region", { name: "Service" });
      expect(
        within(service).getByRole("link", { name: "CRM" }),
      ).toHaveAttribute("href", "/data-studio/services/1");
      expect(screen.getByLabelText("The service's URL")).toHaveTextContent(
        "{{variables.crm_base_url}}/api",
      );
      expect(screen.getByLabelText("Path")).toHaveValue(
        "/deals/{{params.deal_id}}",
      );
      const serviceHeaders = screen.getByRole("list", {
        name: "The service's headers",
      });
      expect(
        within(serviceHeaders).getByText(
          "Authorization: Bearer {{secrets.crm_api_token}}",
        ),
      ).toBeInTheDocument();
      expect(
        within(serviceHeaders).getByText("From the service"),
      ).toBeInTheDocument();
    });

    it("marks a service header that a header of the action's replaces", async () => {
      setup({
        action: createMockHttpAction({
          ...REQUEST_DISCOUNT,
          http_action: {
            ...REQUEST_DISCOUNT.http_action,
            request: {
              ...REQUEST_DISCOUNT.http_action.request,
              headers: { authorization: "Bearer {{secrets.other_token}}" },
            },
          },
        }),
      });

      const serviceHeaders = await screen.findByRole("list", {
        name: "The service's headers",
      });
      expect(
        within(serviceHeaders).getByText("Replaced by the action's"),
      ).toBeInTheDocument();
      expect(
        within(screen.getByRole("region", { name: "Secrets" })).getByRole(
          "listitem",
          { name: "other_token" },
        ),
      ).toBeInTheDocument();
    });

    it("says when the action's service is missing", async () => {
      setup({ services: [] });

      expect(
        await screen.findByText(/This action's service is missing/),
      ).toBeInTheDocument();
      expect(screen.getByLabelText("Path")).toBeInTheDocument();
    });
  });

  describe("parameters", () => {
    it("shows every parameter as a card with its fields, and links the request on the Definition tab", async () => {
      const { router } = setup({
        initialRoute: "/data-studio/actions/1/parameters",
      });

      for (const name of ["Deal Id", "Legacy"]) {
        const card = await screen.findByRole("region", { name });
        expect(within(card).getByLabelText("Label")).toBeDisabled();
        expect(within(card).getByLabelText("Type")).toBeDisabled();
        expect(
          within(card).getByRole("switch", { name: /^Required/ }),
        ).toBeDisabled();
      }
      expect(
        within(screen.getByRole("region", { name: "Legacy" })).getByText(
          "Not used",
        ),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: /Remove/ }),
      ).not.toBeInTheDocument();

      await userEvent.click(
        within(screen.getByRole("region", { name: "Parameters" })).getByRole(
          "link",
          { name: "the request" },
        ),
      );
      expect(await screen.findByLabelText("Path")).toBeInTheDocument();
      expect(router?.location.pathname).toBe("/data-studio/actions/1");
    });
  });

  describe("response", () => {
    it("shows a part of the service's response the action doesn't set as from the service", async () => {
      setup({ initialRoute: "/data-studio/actions/1/response" });

      const errorMessage = await screen.findByRole("region", {
        name: "Error message",
      });
      expect(
        within(errorMessage).getByText("From the service: errors[0].message"),
      ).toBeInTheDocument();
      expect(
        within(errorMessage).getByLabelText("Error message path"),
      ).toHaveValue("");
    });

    it("shows the service's failure conditions while the action has none of its own", async () => {
      setup({
        initialRoute: "/data-studio/actions/1/response",
        services: [
          createMockHttpService({
            ...CRM_SERVICE,
            response: { failure_when: [{ path: "ok", equals: false }] },
          }),
        ],
      });

      const failureWhen = await screen.findByRole("region", {
        name: "Failure when",
      });
      expect(
        within(failureWhen).getByText(
          "From the service, while the action has no conditions of its own:",
        ),
      ).toBeInTheDocument();
      expect(
        within(failureWhen).getByText("ok equals false"),
      ).toBeInTheDocument();
    });

    it("shows the GraphQL default while the action has no conditions of its own", async () => {
      setup({
        action: TEAM_NAME,
        initialRoute: "/data-studio/actions/1/response",
      });

      const failureWhen = await screen.findByRole("region", {
        name: "Failure when",
      });
      expect(
        within(failureWhen).getByText(
          "The GraphQL default, while the action has no conditions of its own:",
        ),
      ).toBeInTheDocument();
      expect(within(failureWhen).queryAllByRole("button")).toHaveLength(0);
    });
  });

  describe("cache", () => {
    it("shows the cache the action keeps from its service", async () => {
      setup({
        action: TEAM_NAME,
        services: [CACHING_SERVICE],
        initialRoute: "/data-studio/actions/1/response",
      });

      const cache = await screen.findByRole("region", { name: "Cache" });
      expect(within(cache).getByText(/from the service/)).toBeInTheDocument();
      expect(
        within(cache).getByRole("textbox", {
          name: "Reuse a successful result for",
        }),
      ).toBeDisabled();
      expect(
        within(cache).getByRole("switch", { name: "Don't cache" }),
      ).toBeDisabled();
    });

    it("has no cache row for an action of a service that doesn't cache", async () => {
      setup({
        action: TEAM_NAME,
        initialRoute: "/data-studio/actions/1/response",
      });

      expect(
        await screen.findByRole("region", { name: "Result" }),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("region", { name: "Cache" }),
      ).not.toBeInTheDocument();
    });

    it("clears the cached results", async () => {
      setup({
        action: TEAM_NAME,
        services: [CACHING_SERVICE],
        initialRoute: "/data-studio/actions/1/response",
      });

      await userEvent.click(
        await screen.findByRole("button", { name: "Clear cache" }),
      );
      await clickButton(await screen.findByRole("dialog"), "Clear cache");

      await waitFor(() =>
        expect(
          fetchMock.callHistory.calls("http-action-1-cache-invalidate"),
        ).toHaveLength(1),
      );
    });
  });

  describe("test", () => {
    it("runs the saved action from the Test tab", async () => {
      setupTestActionEndpoint(createMockActionTestResult());
      setup({ initialRoute: "/data-studio/actions/1/test" });

      await sendTest();

      await waitFor(() =>
        expect(getRouteRequestBodies("action-test")).toEqual([
          { action_id: REQUEST_DISCOUNT.id, parameters: { deal_id: 5 } },
        ]),
      );
    });

    it("says a test calls the service even while the action caches the result its service keeps", async () => {
      setup({
        services: [CACHING_SERVICE],
        initialRoute: "/data-studio/actions/1/test",
      });

      expect(
        await screen.findByText(
          "A test always calls the service, even though the action caches its result.",
        ),
      ).toBeInTheDocument();
    });

    it("names a failure condition the action takes from its service", async () => {
      setupTestActionEndpoint(
        createMockActionTestResult({
          error: {
            message: "The request failed.",
            "error-code": "failure-condition",
            "failure-condition": { index: 0, path: "ok" },
          },
        }),
      );
      setup({
        services: [
          {
            ...CRM_SERVICE,
            response: { failure_when: [{ path: "ok", equals: false }] },
          },
        ],
        initialRoute: "/data-studio/actions/1/test",
      });

      await sendTest();

      expect(
        await screen.findByText("Failed: condition 1, ok equals false"),
      ).toBeInTheDocument();
    });
  });

  describe("dependencies", () => {
    it("shows the action in the dependency graph on its Dependencies tab", async () => {
      const { router } = setup({ hasDependencies: true });

      await userEvent.click(
        await screen.findByRole("tab", { name: "Dependencies" }),
      );

      expect(router?.location.pathname).toBe(
        "/data-studio/actions/1/dependencies",
      );
      expect(await screen.findByTestId("dependency-graph")).toHaveTextContent(
        "The graph of action 1 at /data-studio/actions/1/dependencies",
      );
    });

    it("has no Dependencies tab without the dependencies feature, and opens the Definition tab at its URL", async () => {
      const { router } = setup({
        initialRoute: "/data-studio/actions/1/dependencies",
      });

      expect(await screen.findByLabelText("Path")).toBeInTheDocument();
      expect(router?.location.pathname).toBe("/data-studio/actions/1");
      expect(
        screen.queryByRole("tab", { name: "Dependencies" }),
      ).not.toBeInTheDocument();
    });
  });

  describe("folder", () => {
    it("shows the action's folder in the breadcrumbs", async () => {
      setup({
        action: { ...REQUEST_DISCOUNT, collection_id: 12 },
        collections: [
          createMockCollection({
            id: 12,
            name: "Discounts",
            namespace: "data-actions",
          }),
        ],
      });

      const header = await screen.findByTestId("http-action-header");
      expect(
        await within(header).findByRole("link", { name: "Discounts" }),
      ).toHaveAttribute("href", "/data-studio/actions?expandedId=12");
      expect(
        within(header).getByRole("link", { name: "Data actions" }),
      ).toHaveAttribute("href", "/data-studio/actions");
    });
  });

  describe("archive", () => {
    it("shows an archived action with a banner that offers no restore or delete", async () => {
      setup({
        action: createMockHttpAction({ ...REQUEST_DISCOUNT, archived: true }),
      });

      expect(
        await screen.findByText("This HTTP action is archived"),
      ).toBeInTheDocument();
      expect(
        screen.getByText("Apps can't run it until it's restored."),
      ).toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Restore" }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("button", { name: "Delete permanently" }),
      ).not.toBeInTheDocument();
    });
  });
});
