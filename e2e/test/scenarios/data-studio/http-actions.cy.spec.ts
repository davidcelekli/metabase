import { enableJwtAuth } from "e2e/support/helpers/e2e-jwt-helpers";

const { H } = cy;

const SERVICE_NAME = "CRM";
const GET_DEAL_NAME = "getDeal";
const GET_DEAL_PATH = "/api/v2/deals/{{params.deal_id}}";
const SLACK_ACTION_NAME = "postDealUpdate";

const FOLDER_NAME = "Discounts";
const FOLDER_ENTITY_ID = "discountsfolderhttp01";
const FOLDER_ACTION_NAME = "getDiscountDeal";

/** A Data actions folder with an HTTP action in it, as a push writes them. */
const FOLDER_FILES = {
  "collections/data_actions/discounts.yaml": `name: ${FOLDER_NAME}
entity_id: ${FOLDER_ENTITY_ID}
slug: discounts
namespace: data-actions
serdes/meta:
  - model: Collection
`,
  "collections/data_actions/discounts/getdiscountdeal.yaml": `name: ${FOLDER_ACTION_NAME}
entity_id: dealinfolderhttpactn1
collection_id: ${FOLDER_ENTITY_ID}
type: http_action
http_action:
  service: ${H.HTTP_ACTIONS_CRM_SERVICE_ENTITY_ID}
  parameters:
    - slug: deal_id
      type: integer
      required: true
  request:
    method: GET
    path: "${GET_DEAL_PATH}"
serdes/meta:
  - model: Action
`,
};

describe("scenarios > data studio > HTTP actions", () => {
  beforeEach(() => {
    H.restore();
    cy.signInAsAdmin();
    H.activateToken("bleeding-edge");
    H.launchHttpActionsTestBackend();

    cy.intercept("POST", "/api/ee/http-action/test").as("testAction");
  });

  afterEach(() => {
    H.shutdownHttpActionsTestBackend();
  });

  it("shows synced actions and their service read-only, needing setup until this instance sets the service's values, and tests the saved actions", () => {
    enableJwtAuth();
    H.updateSetting("http-request-identity-allowed-origins", [
      H.HTTP_ACTIONS_TEST_BACKEND_URL,
    ]);
    H.createHttpActionsSlackEchoValues();
    // read-write, so that only HTTP actions being read-only keeps them from changing
    H.syncHttpActionsRepository({
      message: "Add the Deal desk app and the HTTP actions",
      syncType: "read-write",
    });

    cy.log("the action needs its service's values, and its pages only show it");
    cy.visit("/data-studio/actions");
    getActionRow(GET_DEAL_NAME).should("contain", "Needs setup").click();
    cy.findByTestId("http-action-page").within(() => {
      cy.findByRole("alert", { name: "Managed in git" }).should("be.visible");
      cy.findByLabelText("Path")
        .should("have.value", GET_DEAL_PATH)
        .and("be.disabled");
      cy.findByLabelText("Method").should("be.disabled");
    });
    cy.findByTestId("http-action-header").within(() => {
      cy.findByRole("tab", { name: "Parameters" }).should("be.visible");
      cy.findByRole("button", { name: "Save" }).should("not.exist");
      cy.findByRole("button", { name: "Action options" }).should("not.exist");
    });

    cy.findByRole("tab", { name: "Parameters" }).click();
    cy.findByRole("region", { name: "Deal Id" })
      .findByLabelText("Type")
      .should("have.value", "Integer")
      .and("be.disabled");

    cy.findByRole("tab", { name: "Response" }).click();
    cy.findByRole("region", { name: "Result" })
      .findByDisplayValue("amount")
      .should("be.disabled");

    cy.log("its service's definition is read-only too");
    cy.findByRole("tab", { name: "Definition" }).click();
    cy.findByTestId("http-action-page")
      .findByRole("link", { name: SERVICE_NAME })
      .click();
    cy.findByTestId("http-service-header").within(() => {
      cy.findByText("Needs setup").should("be.visible");
      cy.findByRole("button", { name: "Save" }).should("not.exist");
      cy.findByRole("button", { name: `${SERVICE_NAME} options` }).should(
        "not.exist",
      );
    });
    cy.findByTestId("http-service-page").within(() => {
      cy.findByRole("alert", { name: "Synced service" }).should("be.visible");
      cy.findByLabelText("Service URL")
        .should("have.value", "{{env.crm_base_url}}")
        .and("be.disabled");
    });

    cy.log("the values it uses are this instance's, so they are set here");
    openServiceTab("Variables");
    cy.findByRole("row", { name: /crm_base_url/ }).click();
    cy.findByLabelText("Value").type(H.HTTP_ACTIONS_TEST_BACKEND_URL);
    saveValuePageAndGoBackToService(SERVICE_NAME);

    openServiceTab("Secrets");
    cy.findByRole("row", { name: /crm_api_token/ }).click();
    cy.findByLabelText("Value").type(H.HTTP_ACTIONS_CRM_API_TOKEN);
    cy.findByLabelText("Allowed origins").type(H.HTTP_ACTIONS_TEST_BACKEND_URL);
    saveValuePageAndGoBackToService(SERVICE_NAME);

    cy.findByTestId("http-service-header")
      .findByText("OK")
      .should("be.visible");

    cy.log("then the action can run, and its Test tab runs it as saved");
    H.DataStudio.breadcrumbs()
      .findByRole("link", { name: "Data actions" })
      .click();
    getActionRow(GET_DEAL_NAME)
      .should("be.visible")
      .and("not.contain", "Needs setup")
      .click();
    cy.findByRole("tab", { name: "Test" }).click();
    cy.findByTestId("http-action-test-panel").within(() => {
      cy.findByLabelText(/Deal/).type("42");
      cy.findByRole("button", { name: /Send/ }).click();
    });
    cy.wait("@testAction").then(({ request }) => {
      expect(request.body).to.have.property("action_id");
      expect(request.body).not.to.have.property("action");
    });
    cy.findByRole("region", { name: "Request" })
      .should(
        "contain",
        `GET ${H.HTTP_ACTIONS_TEST_BACKEND_URL}/api/v2/deals/42`,
      )
      .and("contain", "Bearer ***")
      .and("not.contain", H.HTTP_ACTIONS_CRM_API_TOKEN);
    cy.findByRole("region", { name: "What the app gets" })
      .findByTestId("http-action-test-body")
      .should("contain", '"name": "Deal 42"');
    H.getHttpActionsTestBackendRequests({
      method: "GET",
      path: "/api/v2/deals/42",
    }).then((calls) => {
      expect(calls).to.have.length(1);
      expect(calls[0]).to.deep.nested.include({
        "headers.authorization": `Bearer ${H.HTTP_ACTIONS_CRM_API_TOKEN}`,
      });
    });

    cy.log(
      "an action of the built-in Slack service runs on this instance's values too",
    );
    H.DataStudio.breadcrumbs()
      .findByRole("link", { name: "Data actions" })
      .click();
    getActionRow(SLACK_ACTION_NAME).click();
    cy.findByRole("tab", { name: "Test" }).click();
    cy.findByTestId("http-action-test-panel").within(() => {
      cy.findByLabelText(/Text/).type("Deployed");
      cy.findByRole("button", { name: /Send/ }).click();
    });
    cy.wait("@testAction");
    cy.findByRole("region", { name: "Request" })
      .should(
        "contain",
        `POST ${H.HTTP_ACTIONS_TEST_BACKEND_URL}/echo/chat.postMessage`,
      )
      .and("not.contain", H.HTTP_ACTIONS_SLACK_BOT_TOKEN);
    H.getHttpActionsTestBackendRequests({
      method: "POST",
      path: "/echo/chat.postMessage",
    }).then((posts) => {
      expect(posts).to.have.length(1);
      expect(posts[0]).to.deep.nested.include({
        "headers.authorization": `Bearer ${H.HTTP_ACTIONS_SLACK_BOT_TOKEN}`,
        body: { channel: H.HTTP_ACTIONS_SLACK_CHANNEL, text: "Deployed" },
      });
    });
  });

  it("keeps a folder that holds an HTTP action read-only, while its permissions can change", () => {
    H.syncHttpActionsRepository({
      message: "Add the HTTP actions, one of them in a folder",
      syncType: "read-write",
      files: FOLDER_FILES,
    });
    cy.request("POST", "/api/collection", {
      name: "Drafts",
      namespace: "data-actions",
    });

    cy.log("a folder without an HTTP action can be edited");
    cy.visit("/data-studio/actions");
    openFolderMenu("Drafts");
    H.popover().within(() => {
      cy.findByRole("menuitem", { name: /Edit folder details/ }).should(
        "be.visible",
      );
      cy.findByRole("menuitem", { name: /Archive/ }).should("be.visible");
    });
    cy.realPress("Escape");
    H.popover({ skipVisibilityCheck: true }).should("not.exist");

    cy.log("the folder that holds one can't");
    getActionRow(FOLDER_NAME).click();
    getActionRow(FOLDER_ACTION_NAME).should("be.visible");
    openFolderMenu(FOLDER_NAME);
    H.popover().within(() => {
      cy.findByRole("menuitem", { name: /Change permissions/ }).should(
        "be.visible",
      );
      cy.findByRole("menuitem", { name: /Edit folder details/ }).should(
        "not.exist",
      );
      cy.findByRole("menuitem", { name: /Archive/ }).should("not.exist");
      cy.findByRole("menuitem", { name: /Change permissions/ }).click();
    });
    H.modal().findByText(`Permissions for ${FOLDER_NAME}`).should("be.visible");
  });
});

function getActionRow(name: string) {
  return cy
    .findByTestId("library-page")
    .findByRole("row", { name: new RegExp(name) });
}

function openFolderMenu(name: string) {
  getActionRow(name).findByRole("button", { name: "Folder options" }).click();
}

function openServiceTab(name: "Secrets" | "Variables") {
  cy.findByTestId("http-service-header").findByRole("tab", { name }).click();
}

/** Saves a new secret or variable on its page, waits for the saved one's page, and goes back to its service. */
function saveValuePageAndGoBackToService(serviceName: string) {
  cy.findByTestId("http-request-value-header")
    .findByRole("button", { name: "Save" })
    .click();
  cy.location("pathname").should("match", /\/\d+$/);
  cy.findByTestId("http-request-value-header")
    .findByRole("link", { name: serviceName })
    .click();
}
