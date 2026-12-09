import { renderWithProviders, screen } from "__support__/ui";

import {
  type HttpActionParameterFields,
  type HttpParameterValue,
  ParameterLimitInputs,
  ParameterValueField,
} from "./index";

type SetupOpts = {
  parameter: Pick<HttpActionParameterFields, "type" | "values" | "items">;
  value?: HttpParameterValue;
  maxLength?: number;
};

function setup({ parameter, value, maxLength }: SetupOpts) {
  renderWithProviders(
    <ParameterValueField
      parameter={parameter}
      value={value}
      label="Due"
      maxLength={maxLength}
      onChange={jest.fn<void, [HttpParameterValue | undefined]>()}
    />,
  );
}

describe("ParameterValueField", () => {
  it("picks a date natively", () => {
    setup({ parameter: { type: "date" }, value: "2026-01-31" });
    const input = screen.getByLabelText("Due");
    expect(input).toHaveAttribute("type", "date");
    expect(input).toHaveValue("2026-01-31");
  });

  it("is disabled without an onChange", () => {
    renderWithProviders(
      <ParameterValueField
        parameter={{ type: "list", items: { type: "integer" } }}
        value={[]}
        label="Due"
      />,
    );
    expect(screen.getByPlaceholderText("Empty list")).toBeDisabled();
  });

  it("shows a date and time with a zone offset", () => {
    setup({ parameter: { type: "datetime" }, value: "2026-01-01T10:00:00Z" });
    expect(screen.getByLabelText("Due")).toHaveValue("2026-01-01T10:00:00Z");
  });

  it.each([
    { maxLength: 256, tagName: "TEXTAREA" },
    { maxLength: 255, tagName: "INPUT" },
  ])(
    "types a string of up to $maxLength characters in an $tagName",
    ({ maxLength, tagName }) => {
      setup({ parameter: { type: "string" }, maxLength });
      expect(screen.getByLabelText("Due").tagName).toBe(tagName);
    },
  );
});

describe("ParameterLimitInputs", () => {
  it.each([
    { type: "integer", labels: ["Minimum", "Maximum"] },
    { type: "string", labels: ["Maximum length"] },
    { type: "list", labels: ["Minimum items", "Maximum items"] },
    { type: "boolean", labels: [] },
  ] as const)("offers the limits of a $type parameter", ({ type, labels }) => {
    renderWithProviders(<ParameterLimitInputs type={type} limits={{}} />);
    expect(screen.queryAllByRole("textbox")).toHaveLength(labels.length);
    labels.forEach((label) =>
      expect(screen.getByLabelText(label)).toBeDisabled(),
    );
  });
});
