import userEvent from "@testing-library/user-event";
import fetchMock, { type CallLog } from "fetch-mock";
import { P, isMatching } from "ts-pattern";

import {
  parseRequestBody,
  setupCollectionItemsEndpoint,
  setupHttpActionsEndpoints,
  setupHttpServicesEndpoints,
} from "__support__/server-mocks";
import { mockRemoteSyncSettings } from "__support__/settings";
import { createMockState } from "__support__/state";
import {
  act,
  mockGetBoundingClientRect,
  renderWithProviders,
  screen,
  waitFor,
  within,
} from "__support__/ui";
import { reinitialize } from "metabase/plugins";
import { Route } from "metabase/router";
import { defer } from "metabase/utils/promise";
import { EnterpriseApi, useListDataAppsQuery } from "metabase-enterprise/api";
import { ENTERPRISE_TAG_TYPES } from "metabase-enterprise/api/tags";
import {
  type BaseEntityId,
  type DataApp,
  type WritebackActionId,
  isBaseEntityID,
} from "metabase-types/api";
import {
  createMockCollectionItem,
  createMockDataApp,
  createMockHttpAction,
  createMockHttpService,
  createMockUser,
} from "metabase-types/api/mocks";
import { createMockEntityId } from "metabase-types/api/mocks/entity-id";

import { DataAppActionsPage } from "./DataAppActionsPage";

const SALES_APP = createMockDataApp({
  slug: "sales",
  name: "Sales",
  resource_collection_id: 7,
});

const ADD_DEAL = createMockCollectionItem({
  id: 21,
  model: "action",
  name: "addDeal",
});

const REQUEST_DISCOUNT = createMockHttpAction();

const POST_UPDATE = createMockHttpAction({
  id: 2,
  name: "postUpdate",
  status: {
    status: "needs-setup",
    reasons: ["These secrets aren't set: slack_bot_token."],
  },
});

const LOOKUP_DEAL = createMockHttpAction({
  id: 3,
  name: "lookupDeal",
});

const OLD_WEBHOOK = createMockHttpAction({
  id: 4,
  name: "oldWebhook",
  archived: true,
});

const MISSING_ID = createMockEntityId("gOnEaCtIoNeNtItYiDxx1");

const HTTP_ACTIONS = [REQUEST_DISCOUNT, POST_UPDATE, LOOKUP_DEAL, OLD_WEBHOOK];

function readEntityIds(call: CallLog): BaseEntityId[] {
  const body = parseRequestBody(call);
  if (isMatching({ entity_ids: P.array(P.when(isBaseEntityID)) }, body)) {
    return body.entity_ids;
  }
  throw new Error(`unexpected request body: ${JSON.stringify(body)}`);
}

// a test that fails while it holds a request must not leave it pending for the next one
let releaseHeldRequests: (() => void)[] = [];

type DataAppActionsServerOpts = {
  allowedHttpActions: BaseEntityId[];
  /** What the app reports as missing, when it disagrees with the actions. */
  reportedMissingActions?: BaseEntityId[];
  /** A list read that answers with a server error. */
  failingRequest?: "http-actions" | "http-services";
};

const SERVER_ERROR = { status: 500, body: { message: "Server error" } };

const FAILING_REQUEST_URLS = {
  "http-actions": "path:/api/action",
  "http-services": "path:/api/ee/http-service",
};

/**
 * Keeps the app's allowed actions and the HTTP actions on a fake server, which
 * reports as missing the listed ids that name no live HTTP action, as the
 * backend does. Its saves and its reads of the app can be held, to check what
 * the page sends meanwhile.
 */
function setupDataAppActionsServer({
  allowedHttpActions,
  reportedMissingActions,
  failingRequest,
}: DataAppActionsServerOpts) {
  let allowed = allowedHttpActions;
  let heldSave: Promise<void> | undefined;
  let heldAppRead: Promise<void> | undefined;

  // the first route that matches answers
  if (failingRequest !== undefined) {
    fetchMock.get(FAILING_REQUEST_URLS[failingRequest], SERVER_ERROR);
  }
  const { getActions, setActions } = setupHttpActionsEndpoints(HTTP_ACTIONS);
  const isLive = (entityId: BaseEntityId) =>
    getActions().some(
      (action) => action.entity_id === entityId && !action.archived,
    );
  const getApp = (): DataApp => ({
    ...SALES_APP,
    allowed_http_actions: allowed,
    missing_actions:
      reportedMissingActions ??
      allowed.filter((entityId) => !isLive(entityId)).sort(),
  });
  const hold = () => {
    const held = defer<void>();
    const release = () => held.resolve();
    releaseHeldRequests.push(release);
    return { promise: held.promise, release };
  };

  fetchMock.get("path:/api/ee/apps", () => [getApp()]);
  fetchMock.get(`path:/api/ee/apps/${SALES_APP.slug}`, async () => {
    await heldAppRead;
    return getApp();
  });
  fetchMock.put(
    `path:/api/ee/apps/${SALES_APP.slug}/allowed-http-actions`,
    async (call) => {
      await heldSave;
      allowed = readEntityIds(call);
      return getApp();
    },
  );
  setupHttpServicesEndpoints([createMockHttpService()]);
  setupCollectionItemsEndpoint({
    collection: { id: SALES_APP.resource_collection_id },
    collectionItems: [ADD_DEAL],
  });

  return {
    /** Archives the stored action, as an import does. */
    archiveAction: (id: WritebackActionId) =>
      setActions(
        getActions().map((action) =>
          action.id === id ? { ...action, archived: true } : action,
        ),
      ),
    holdSaves: () => {
      const { promise, release } = hold();
      heldSave = promise;
      return release;
    },
    holdAppReads: () => {
      const { promise, release } = hold();
      heldAppRead = promise;
      return release;
    },
  };
}

function AppListProbe() {
  const { data: apps = [] } = useListDataAppsQuery();
  return (
    <div data-testid="app-list">
      {apps
        .map((app) => `${app.slug}: ${app.allowed_http_actions.length}`)
        .join(", ")}
    </div>
  );
}

type SetupOpts = Partial<DataAppActionsServerOpts> & {
  isRemoteSyncReadOnly?: boolean;
  withAppList?: boolean;
};

function setup({
  allowedHttpActions = [REQUEST_DISCOUNT.entity_id, POST_UPDATE.entity_id],
  reportedMissingActions,
  failingRequest,
  isRemoteSyncReadOnly = false,
  withAppList = false,
}: SetupOpts = {}) {
  const server = setupDataAppActionsServer({
    allowedHttpActions,
    reportedMissingActions,
    failingRequest,
  });
  const state = createMockState({
    currentUser: createMockUser({ is_superuser: true }),
    settings: mockRemoteSyncSettings(isRemoteSyncReadOnly),
  });

  const view = renderWithProviders(
    <>
      <Route
        path="/data-studio/apps/:slug/actions"
        element={
          <>
            <DataAppActionsPage />
            {withAppList && <AppListProbe />}
          </>
        }
      />
      {/* The pages the rows open. */}
      <Route path="*" element={null} />
    </>,
    {
      withRouter: true,
      initialRoute: `/data-studio/apps/${SALES_APP.slug}/actions`,
      storeInitialState: state,
    },
  );

  return {
    ...view,
    ...server,
    /** Archives the action as an import does, then refetches what a finished import invalidates. */
    archiveActionByImport: async (id: WritebackActionId) => {
      server.archiveAction(id);
      await act(async () => {
        view.store.dispatch(
          EnterpriseApi.util.invalidateTags([...ENTERPRISE_TAG_TYPES]),
        );
        await fetchMock.callHistory.flush(true);
      });
    },
  };
}

const findRow = (name: string) =>
  screen.findByRole("row", { name: new RegExp(name) });

async function findRemoveItem(name: string) {
  await userEvent.click(
    await screen.findByRole("button", { name: `${name} options` }),
  );
  return screen.findByRole("menuitem", {
    name: /Remove from allowed actions/,
  });
}

async function removeRow(name: string) {
  await userEvent.click(await findRemoveItem(name));
}

function getAppReads() {
  return fetchMock.callHistory.calls(`path:/api/ee/apps/${SALES_APP.slug}`, {
    method: "GET",
  });
}

function getAllowedHttpActionRequests() {
  return fetchMock.callHistory
    .calls(`path:/api/ee/apps/${SALES_APP.slug}/allowed-http-actions`, {
      method: "PUT",
    })
    .map(readEntityIds);
}

/** Opens the Allow dialog, picks the HTTP action named `name` in it, and returns the dialog. */
async function pickActionToAllow(name: string) {
  await userEvent.click(
    await screen.findByRole("button", { name: /Allow HTTP action/ }),
  );
  const dialog = await screen.findByRole("dialog");
  await userEvent.click(within(dialog).getByLabelText("HTTP action"));
  await userEvent.click(await screen.findByRole("option", { name }));
  return dialog;
}

async function confirmAllow(dialog: HTMLElement) {
  await userEvent.click(within(dialog).getByRole("button", { name: "Allow" }));
}

describe("DataAppActionsPage", () => {
  beforeEach(() => {
    mockGetBoundingClientRect({ width: 1000, height: 1000 });
  });

  afterEach(() => {
    releaseHeldRequests.forEach((release) => release());
    releaseHeldRequests = [];
    reinitialize();
  });

  it("lists the app's data actions and its allowed HTTP actions", async () => {
    setup();

    expect(await findRow("addDeal")).toBeInTheDocument();
    expect(await findRow("requestDiscount")).toBeInTheDocument();
    expect(await findRow("postUpdate")).toBeInTheDocument();
    expect(screen.queryByText("lookupDeal")).not.toBeInTheDocument();
  });

  it("lists none of the HTTP actions as missing and offers none to allow when they can't be read", async () => {
    setup({ failingRequest: "http-actions" });

    expect(await findRow("addDeal")).toBeInTheDocument();
    expect(screen.queryByText(/Missing action/)).not.toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Allow HTTP action/ }),
    ).toBeDisabled();
  });

  it("names each HTTP action's service in its type", async () => {
    setup();

    expect(
      within(await findRow("requestDiscount")).getByText("CRM"),
    ).toBeInTheDocument();
  });

  it("still lists every row when the services can't be read", async () => {
    setup({ failingRequest: "http-services" });

    expect(await findRow("postUpdate")).toBeInTheDocument();
    expect(await findRow("requestDiscount")).toBeInTheDocument();
    expect(await findRow("addDeal")).toBeInTheDocument();
  });

  it("opens an HTTP action's page from its row, and an app action's page from its own", async () => {
    const { router } = setup();

    await userEvent.click(await screen.findByText("requestDiscount"));
    expect(router?.location.pathname).toBe("/data-studio/actions/1");

    act(() => {
      router?.navigate(`/data-studio/apps/${SALES_APP.slug}/actions`);
    });
    await userEvent.click(await screen.findByText("addDeal"));
    expect(router?.location.pathname).toBe(
      `/data-studio/apps/${SALES_APP.slug}/actions/21`,
    );
  });

  it("offers only the live HTTP actions that aren't on the list, and allows the one picked", async () => {
    setup();

    await userEvent.click(
      await screen.findByRole("button", { name: /Allow HTTP action/ }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByLabelText("HTTP action"));
    const options = await screen.findAllByRole("option");
    expect(options.map((option) => option.textContent)).toEqual(["lookupDeal"]);

    await userEvent.click(options[0]);
    await confirmAllow(dialog);

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(getAllowedHttpActionRequests()).toEqual([
      [
        REQUEST_DISCOUNT.entity_id,
        POST_UPDATE.entity_id,
        LOOKUP_DEAL.entity_id,
      ],
    ]);
    expect(await findRow("lookupDeal")).toBeInTheDocument();
  });

  it("keeps the dialog open with the error in its footer when allowing fails", async () => {
    fetchMock.put(
      `path:/api/ee/apps/${SALES_APP.slug}/allowed-http-actions`,
      SERVER_ERROR,
    );
    const { store } = setup();

    const dialog = await pickActionToAllow("lookupDeal");
    await confirmAllow(dialog);

    expect(await within(dialog).findByText("Server error")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBe(dialog);
    expect(
      screen.queryByRole("row", { name: /lookupDeal/ }),
    ).not.toBeInTheDocument();
    expect(store.getState().undo).toEqual([]);
  });

  it("allows the action picked even once it leaves the list of HTTP actions while the dialog is open", async () => {
    const { archiveActionByImport } = setup();
    const dialog = await pickActionToAllow("lookupDeal");

    await archiveActionByImport(LOOKUP_DEAL.id);
    await confirmAllow(dialog);

    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(getAllowedHttpActionRequests()).toEqual([
      [
        REQUEST_DISCOUNT.entity_id,
        POST_UPDATE.entity_id,
        LOOKUP_DEAL.entity_id,
      ],
    ]);
  });

  it.each([
    { appReport: "reports it", reportedMissingActions: undefined },
    { appReport: "doesn't report it yet", reportedMissingActions: [] },
  ])(
    "shows a listed id that names no live HTTP action as a broken row when the app $appReport, and removes it from the list",
    async ({ reportedMissingActions }) => {
      setup({
        allowedHttpActions: [REQUEST_DISCOUNT.entity_id, MISSING_ID],
        reportedMissingActions,
      });

      const missingName = `Missing action ${MISSING_ID}`;
      expect(await findRow(missingName)).toBeInTheDocument();

      await removeRow(missingName);

      await waitFor(() =>
        expect(screen.queryByText(missingName)).not.toBeInTheDocument(),
      );
      expect(getAllowedHttpActionRequests()).toEqual([
        [REQUEST_DISCOUNT.entity_id],
      ]);
      expect(screen.getByText("requestDiscount")).toBeInTheDocument();
    },
  );

  it("offers no other change to the list while one is being saved", async () => {
    const { holdSaves } = setup();
    expect(await findRow("postUpdate")).toBeInTheDocument();
    const releaseSave = holdSaves();

    await removeRow("postUpdate");
    await waitFor(() => expect(getAllowedHttpActionRequests()).toHaveLength(1));

    expect(await findRemoveItem("requestDiscount")).toBeDisabled();
    expect(
      screen.getByRole("button", { name: /Allow HTTP action/ }),
    ).toBeDisabled();

    releaseSave();

    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: /Allow HTTP action/ }),
      ).toBeEnabled(),
    );
    expect(getAllowedHttpActionRequests()).toEqual([
      [REQUEST_DISCOUNT.entity_id],
    ]);
  });

  it("waits for the app to be read again before the next removal or allowing an action, so that each builds on the last", async () => {
    const { holdAppReads } = setup();
    expect(await findRow("postUpdate")).toBeInTheDocument();
    const releaseAppReads = holdAppReads();
    const allowButton = screen.getByRole("button", {
      name: /Allow HTTP action/,
    });

    await removeRow("postUpdate");
    await waitFor(() => expect(getAppReads()).toHaveLength(2));
    expect(await findRemoveItem("requestDiscount")).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    expect(allowButton).toBeDisabled();

    releaseAppReads();
    await waitFor(() =>
      expect(screen.queryByText("postUpdate")).not.toBeInTheDocument(),
    );
    await removeRow("requestDiscount");
    await waitFor(() => expect(allowButton).toBeEnabled());
    await confirmAllow(await pickActionToAllow("lookupDeal"));

    await waitFor(() => expect(getAllowedHttpActionRequests()).toHaveLength(3));
    expect(getAllowedHttpActionRequests()).toEqual([
      [REQUEST_DISCOUNT.entity_id],
      [],
      [LOOKUP_DEAL.entity_id],
    ]);
  });

  it("marks an HTTP action that an import archives as missing", async () => {
    const { archiveActionByImport } = setup();
    expect(await findRow("requestDiscount")).toBeInTheDocument();

    await archiveActionByImport(REQUEST_DISCOUNT.id);

    expect(
      await findRow(`Missing action ${REQUEST_DISCOUNT.entity_id}`),
    ).toBeInTheDocument();
    expect(screen.queryByText("requestDiscount")).not.toBeInTheDocument();
  });

  it("refreshes the data app list after a change, so the apps that use an action stay current", async () => {
    setup({ withAppList: true });
    await waitFor(() =>
      expect(screen.getByTestId("app-list")).toHaveTextContent("sales: 2"),
    );

    await removeRow("postUpdate");

    await waitFor(() =>
      expect(screen.getByTestId("app-list")).toHaveTextContent("sales: 1"),
    );
  });

  it("offers no changes to the list under a read-only remote sync", async () => {
    setup({
      allowedHttpActions: [REQUEST_DISCOUNT.entity_id, MISSING_ID],
      isRemoteSyncReadOnly: true,
    });

    const missingName = `Missing action ${MISSING_ID}`;
    expect(await findRow(missingName)).toBeInTheDocument();
    expect(screen.getByText("requestDiscount")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Allow HTTP action/ }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: `${missingName} options` }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "requestDiscount options" }),
    ).not.toBeInTheDocument();
  });
});
