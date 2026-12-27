import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DateInput } from "./date-input";

const field = () => screen.getByRole("textbox", { name: "Rok" });

describe("DateInput", () => {
  it("shows a database date the Croatian way", () => {
    render(<DateInput label="Rok" name="deadline" defaultValue="2027-01-20" />);
    expect(field()).toHaveValue("20.01.2027.");
  });

  it("starts empty without a date and says how to write one", () => {
    render(<DateInput label="Rok" name="deadline" defaultValue={null} />);
    expect(field()).toHaveValue("");
    expect(field()).toHaveAttribute("placeholder", "dd.mm.gggg.");
  });

  it("keeps text that is not a date exactly as it was typed", () => {
    render(<DateInput label="Rok" name="deadline" defaultValue="31.02.2027" />);
    expect(field()).toHaveValue("31.02.2027");
    fireEvent.blur(field());
    expect(field()).toHaveValue("31.02.2027");
  });

  it("tidies a date it understands when the field is left", () => {
    render(<DateInput label="Rok" name="deadline" />);
    fireEvent.change(field(), { target: { value: "1.2.2027" } });
    fireEvent.blur(field());
    expect(field()).toHaveValue("01.02.2027.");
  });

  it("takes the day picked in the calendar, and sends only the typed field", () => {
    const { container } = render(
      <form>
        <DateInput label="Rok" name="deadline" />
      </form>,
    );
    const calendar = container.querySelector<HTMLInputElement>('input[type="date"]');
    expect(calendar).not.toBeNull();
    expect(calendar).not.toHaveAttribute("name");

    fireEvent.change(calendar as HTMLInputElement, { target: { value: "2027-03-18" } });
    expect(field()).toHaveValue("18.03.2027.");
    expect(calendar).toHaveValue("2027-03-18");

    const sent = new FormData(container.querySelector("form") as HTMLFormElement);
    expect([...sent.entries()]).toEqual([["deadline", "18.03.2027."]]);
  });

  it("names the calendar button after its field and announces an error", () => {
    render(<DateInput label="Rok" name="deadline" error="Ovo nije ispravan datum." />);
    expect(screen.getByRole("button", { name: "Otvori kalendar: Rok" })).toBeInTheDocument();
    expect(field()).toHaveAccessibleDescription("Ovo nije ispravan datum.");
    expect(field()).toBeInvalid();
  });
});
