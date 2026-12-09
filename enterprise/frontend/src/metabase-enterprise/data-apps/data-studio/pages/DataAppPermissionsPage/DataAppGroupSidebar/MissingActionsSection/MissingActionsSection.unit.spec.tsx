import userEvent from "@testing-library/user-event";
import fetchMock from "fetch-mock";

import {
  getRouteRequestBodies,
  setupCollectionsEndpoints,
  setupDataAppGroupPermissionWarningsEndpoint,
  setupGroupsEndpoint,
  setupHttpServicesEndpoints,
  setupListDataAppsEndpoint,
} from "__support__/server-mocks";
import { renderWithProviders, screen, waitFor, within } from "__support__/ui";
import { useGetDataAppGroupPermissionWarningsQuery } from "metabase-enterprise/api";
import type { DataApp, DataAppMissingAction } from "metabase-types/api";
import {
  createMockCollection,
  createMockDataApp,
  createMockDataAppGroup,
  createMockDataAppMissingAction,
  createMockGroup,
  createMockHttpService,
} from "metabase-types/api/mocks";
import { createMockEntityId } from "metabase-types/api/mocks/entity-id";

import { MissingActionsSection } from "./MissingActionsSection";

const ACTION_ENTITY_ID = createMockEntityId("rEqUeStDiScOuNtAcTiOn");

const SALES_APP = createMockDataApp({
  id: 1,
  slug: "sales",
  name: "Sales",
  allowed_http_actions: [ACTION_ENTITY_ID],
});

const SUPPORT_APP = createMockDataApp({
  id: 2,
  slug: "support",
  name: "Support",
  allowed_http_actions: [ACTION_ENTITY_ID],
});

const OPS_APP = createMockDataApp({
  id: 3,
  slug: "ops",
  name: "Ops",
  allowed_http_actions: [],
});

const GROUP = createMockDataAppGroup({ id: 7, name: "Finance" });

const WARNINGS_PATH = `path:/api/ee/apps/${SALES_APP.slug}/group-permission-warnings`;

function WarningsReader({ slug }: { slug: string }) {
  useGetDataAppGroupPermissionWarningsQuery(slug);
  return null;
}

type SetupOpts = {
  actions: DataAppMissingAction[];
  apps?: DataApp[];
};

function setup({
  actions,
  apps = [SALES_APP, SUPPORT_APP, OPS_APP],
}: SetupOpts) {
  setupHttpServicesEndpoints([createMockHttpService()]);
  setupListDataAppsEndpoint(apps);
  setupDataAppGroupPermissionWarningsEndpoint(SALES_APP.slug, []);
  setupGroupsEndpoint([
    createMockGroup({
      id: 1,
      name: "All Users",
      magic_group_type: "all-internal-users",
    }),
    createMockGroup({ id: 7, name: "Finance" }),
  ]);
  setupCollectionsEndpoints({
    collections: [
      createMockCollection({
        id: "root",
        name: "Data actions",
        namespace: "data-actions",
      }),
      createMockCollection({
        id: 12,
        name: "Sales actions",
        namespace: "data-actions",
      }),
    ],
  });
  fetchMock.get("path:/api/collection/graph", {
    revision: 5,
    groups: {
      1: { root: "none", 12: "none" },
      7: { root: "none", 12: "none" },
    },
  });
  fetchMock.put(
    "path:/api/collection/graph",
    { revision: 6, groups: {} },
    { name: "graph-put" },
  );

  renderWithProviders(
    <>
      <WarningsReader slug={SALES_APP.slug} />
      <MissingActionsSection app={SALES_APP} group={GROUP} actions={actions} />
    </>,
  );
}

async function openMenu(name: string) {
  const section = await screen.findByRole("region", {
    name: "Missing actions",
  });
  await userEvent.click(within(section).getByLabelText(name));
  return screen.findByRole("menu");
}

async function waitForWarningReads(count: number) {
  await waitFor(() =>
    expect(fetchMock.callHistory.calls(WARNINGS_PATH)).toHaveLength(count),
  );
}

describe("MissingActionsSection", () => {
  it.each([
    { otherActionCount: 0, items: ["Grant access", "Change permissions"] },
    { otherActionCount: 2, items: ["Change permissions"] },
  ])(
    "offers Grant access only for an action alone in its folder: $items",
    async ({ otherActionCount, items }) => {
      setup({
        actions: [
          createMockDataAppMissingAction({
            other_action_count: otherActionCount,
          }),
        ],
      });

      const menu = await openMenu("requestDiscount");
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent),
      ).toEqual(items);
    },
  );

  it("doesn't offer Grant access at the top level", async () => {
    setup({
      actions: [createMockDataAppMissingAction({ collection: null })],
    });

    const menu = await openMenu("requestDiscount");
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Change permissions"]);
  });

  it("names the other apps that list the action before granting, then reads the warnings again", async () => {
    setup({ actions: [createMockDataAppMissingAction()] });
    await waitForWarningReads(1);

    const menu = await openMenu("requestDiscount");
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: /Grant access/ }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByText("Support")).toBeInTheDocument();
    expect(within(dialog).queryByText("Sales")).not.toBeInTheDocument();
    expect(within(dialog).queryByText("Ops")).not.toBeInTheDocument();

    await userEvent.click(
      within(dialog).getByRole("button", { name: "Grant access" }),
    );

    await waitFor(() =>
      expect(getRouteRequestBodies("graph-put")).toEqual([
        {
          namespace: "data-actions",
          revision: 5,
          groups: { 7: { 12: "read" } },
        },
      ]),
    );
    await waitForWarningReads(2);
  });

  it("opens the folder's permissions in place, and reads the warnings again once they are saved", async () => {
    setup({
      actions: [createMockDataAppMissingAction({ other_action_count: 2 })],
    });
    await waitForWarningReads(1);

    const menu = await openMenu("requestDiscount");
    await userEvent.click(
      within(menu).getByRole("menuitem", { name: /Change permissions/ }),
    );

    const dialog = await screen.findByRole("dialog");
    expect(
      await within(dialog).findByRole("heading", {
        name: "Permissions for Sales actions",
      }),
    ).toBeInTheDocument();

    const financeRow = within(dialog).getByRole("row", { name: /Finance/ });
    await userEvent.click(within(financeRow).getByTestId("permissions-select"));
    await userEvent.click(
      within(screen.getByRole("listbox")).getByText("View"),
    );
    await userEvent.click(within(dialog).getByRole("button", { name: "Save" }));

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    await waitForWarningReads(2);
  });
});
