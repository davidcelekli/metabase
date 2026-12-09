import { waitFor } from "@testing-library/react";
import fetchMock from "fetch-mock";

import { getStore } from "__support__/entities-store";
import { Api, actionApi, collectionApi } from "metabase/api";

import { dataAppApi } from "./data-app";

const SLUGS = ["sales", "support"];

let activeStore: ReturnType<typeof getStore> | undefined;

function warningsPath(slug: string) {
  return `path:/api/ee/apps/${slug}/group-permission-warnings`;
}

async function setup() {
  for (const slug of SLUGS) {
    fetchMock.get(warningsPath(slug), []);
  }
  const store = getStore({ [Api.reducerPath]: Api.reducer }, {}, [
    Api.middleware,
  ]);
  activeStore = store;
  for (const slug of SLUGS) {
    store.dispatch(
      dataAppApi.endpoints.getDataAppGroupPermissionWarnings.initiate(slug),
    );
  }
  await waitFor(() => {
    for (const slug of SLUGS) {
      expect(fetchMock.callHistory.calls(warningsPath(slug))).toHaveLength(1);
    }
  });
  return { store };
}

describe("dataAppApi permission warnings", () => {
  afterEach(() => {
    activeStore?.dispatch(Api.util.resetApiState());
    activeStore = undefined;
  });

  it("should refetch every app's warnings after a collection permissions change", async () => {
    const { store } = await setup();
    fetchMock.put("path:/api/collection/graph", {});

    await store.dispatch(
      collectionApi.endpoints.updateCollectionPermissionsGraph.initiate({
        namespace: "data-actions",
        revision: 1,
        groups: { 2: { 3: "read" } },
      }),
    );

    await waitFor(() => {
      for (const slug of SLUGS) {
        expect(fetchMock.callHistory.calls(warningsPath(slug))).toHaveLength(2);
      }
    });
  });

  it("should refetch every app's warnings after an action moves", async () => {
    const { store } = await setup();
    fetchMock.put("path:/api/action/1", { id: 1, collection_id: 3 });

    await store.dispatch(
      actionApi.endpoints.updateAction.initiate({ id: 1, collection_id: 3 }),
    );

    await waitFor(() => {
      for (const slug of SLUGS) {
        expect(fetchMock.callHistory.calls(warningsPath(slug))).toHaveLength(2);
      }
    });
  });
});
