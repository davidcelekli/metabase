import { renderHookWithProviders } from "__support__/ui";
import { createMockHttpAction } from "metabase-types/api/mocks";

import { useHttpActionRowDecorator } from "./use-http-action-row-decorator";

function setup() {
  const { result } = renderHookWithProviders(
    () => useHttpActionRowDecorator(),
    {},
  );
  return result;
}

describe("useHttpActionRowDecorator", () => {
  it("shows an HTTP action unlocked", () => {
    const result = setup();

    expect(result.current(createMockHttpAction()).isLocked).toBe(false);
  });

  it("shows no badge for an OK action", () => {
    const result = setup();

    expect(
      result.current(
        createMockHttpAction({ status: { status: "ok", reasons: [] } }),
      ).badge,
    ).toBeNull();
  });
});
