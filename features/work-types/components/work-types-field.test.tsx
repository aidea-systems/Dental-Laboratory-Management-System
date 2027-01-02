import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { describe, expect, it } from "vitest";
import { KINDS_FIELD, kindRows, type KindRow } from "../job-kinds";
import { WorkTypesField } from "./work-types-field";

// Invented kinds of work.
const OPTIONS = [
  { id: "11111111-1111-4111-8111-111111111111", name: "Implantat" },
  { id: "22222222-2222-4222-8222-222222222222", name: "Keramička krunica" },
  { id: "33333333-3333-4333-8333-333333333333", name: "Proteza" },
];

/** The field as a form holds it: the form keeps the rows. */
function Field({ start = kindRows(null), error }: { start?: KindRow[]; error?: string }) {
  const [rows, setRows] = useState(start);
  return (
    <form>
      <WorkTypesField value={rows} onChange={setRows} options={OPTIONS} error={error} />
    </form>
  );
}

const sent = (container: HTMLElement) => {
  const hidden = container.querySelector<HTMLInputElement>(`input[name="${KINDS_FIELD}"]`);
  return JSON.parse(hidden?.value ?? "null") as KindRow[];
};
const row = (number: number) => within(screen.getByRole("group", { name: `Vrsta rada ${number}` }));

describe("the kinds of work of a job", () => {
  it("starts with one row, quantity 1, and nothing to remove", () => {
    const { container } = render(<Field />);
    expect(screen.getAllByRole("group")).toHaveLength(2); // the fieldset and its one row
    expect(row(1).getByLabelText("Količina")).toHaveValue("1");
    expect(screen.queryByRole("button", { name: /Ukloni/ })).toBeNull();
    expect(sent(container)).toEqual([{ workTypeId: "", quantity: "1" }]);
  });

  it("adds a kind with its quantity and sends the rows in their order", async () => {
    const user = userEvent.setup();
    const { container } = render(<Field />);

    await user.selectOptions(row(1).getByLabelText("Vrsta rada"), "Implantat");
    await user.click(screen.getByRole("button", { name: "Dodaj vrstu rada" }));
    await user.selectOptions(row(2).getByLabelText("Vrsta rada"), "Keramička krunica");
    await user.clear(row(2).getByLabelText("Količina"));
    await user.type(row(2).getByLabelText("Količina"), "3");

    expect(sent(container)).toEqual([
      { workTypeId: OPTIONS[0]?.id, quantity: "1" },
      { workTypeId: OPTIONS[1]?.id, quantity: "3" },
    ]);
  });

  it("does not offer in one row what another row has", async () => {
    const user = userEvent.setup();
    render(<Field />);
    await user.selectOptions(row(1).getByLabelText("Vrsta rada"), "Implantat");
    await user.click(screen.getByRole("button", { name: "Dodaj vrstu rada" }));

    expect(row(2).queryByRole("option", { name: "Implantat" })).toBeNull();
    expect(row(2).getByRole("option", { name: "Proteza" })).toBeInTheDocument();
    // The row's own choice stays among its options.
    expect(row(1).getByRole("option", { name: "Implantat" })).toBeInTheDocument();
  });

  it("removes a row, names the row on each button, and offers no more rows than kinds", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <Field
        start={[
          { workTypeId: OPTIONS[0]?.id ?? "", quantity: "1" },
          { workTypeId: OPTIONS[1]?.id ?? "", quantity: "2" },
          { workTypeId: OPTIONS[2]?.id ?? "", quantity: "1" },
        ]}
      />,
    );
    expect(screen.queryByRole("button", { name: "Dodaj vrstu rada" })).toBeNull();

    // The test's own page leaves out the space a browser reads between the two parts.
    await user.click(screen.getByRole("button", { name: /^Ukloni\s*Vrsta rada 1$/ }));
    expect(sent(container)).toEqual([
      { workTypeId: OPTIONS[1]?.id, quantity: "2" },
      { workTypeId: OPTIONS[2]?.id, quantity: "1" },
    ]);
    expect(screen.getByRole("button", { name: "Dodaj vrstu rada" })).toBeInTheDocument();
  });

  it("says what is wrong as plain text under the rows", () => {
    render(<Field error="Odaberite vrstu rada." />);
    expect(screen.getByText("Odaberite vrstu rada.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
