import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Input, Textarea } from "./input";
import { Select } from "./select";

describe("Input", () => {
  it("ties the visible label to the control", () => {
    render(<Input label="Naziv ordinacije" />);
    expect(screen.getByLabelText("Naziv ordinacije")).toBeInstanceOf(HTMLInputElement);
  });

  it("marks an optional field in the label", () => {
    render(<Input label="Telefon" optional />);
    expect(screen.getByText("(neobavezno)")).toBeInTheDocument();
    expect(screen.getByLabelText(/Telefon/)).toBeInTheDocument();
  });

  it("announces the error and marks the control invalid", () => {
    render(<Input label="Količina" error="Upišite broj." />);
    const input = screen.getByLabelText("Količina");
    expect(input).toHaveAttribute("aria-invalid", "true");
    expect(input).toHaveAccessibleDescription("Upišite broj.");
  });

  it("describes the control with the hint and the error together", () => {
    render(<Input label="Količina" hint="Decimale pišite sa zarezom." error="Upišite broj." />);
    expect(screen.getByLabelText("Količina")).toHaveAccessibleDescription(
      "Decimale pišite sa zarezom. Upišite broj.",
    );
  });

  it("is not marked invalid without an error", () => {
    render(<Input label="Količina" />);
    const input = screen.getByLabelText("Količina");
    expect(input).not.toHaveAttribute("aria-invalid");
    expect(input).not.toHaveAttribute("aria-describedby");
  });

  it("gives two fields with the same label different ids", () => {
    render(
      <>
        <Input label="Napomena" />
        <Input label="Napomena" />
      </>,
    );
    const [first, second] = screen.getAllByLabelText("Napomena");
    expect(first?.id).not.toBe(second?.id);
  });
});

describe("Textarea", () => {
  it("ties the label to the control and shows errors", () => {
    render(<Textarea label="Napomena o radu" error="Upišite napomenu." />);
    const textarea = screen.getByLabelText("Napomena o radu");
    expect(textarea).toBeInstanceOf(HTMLTextAreaElement);
    expect(textarea).toHaveAccessibleDescription("Upišite napomenu.");
  });
});

describe("Select", () => {
  it("shows the placeholder as an unselectable first choice", () => {
    render(
      <Select label="Prioritet" placeholder="Odaberite prioritet" defaultValue="">
        <option value="normal">Normalno</option>
        <option value="urgent">Hitno</option>
      </Select>,
    );
    const select = screen.getByLabelText("Prioritet");
    expect(select).toHaveValue("");
    expect(screen.getByRole("option", { name: "Odaberite prioritet" })).toBeDisabled();
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("announces the error", () => {
    render(
      <Select label="Prioritet" error="Odaberite prioritet.">
        <option value="normal">Normalno</option>
      </Select>,
    );
    expect(screen.getByLabelText("Prioritet")).toHaveAccessibleDescription("Odaberite prioritet.");
  });

  it("keeps the chosen value when the form is reset, as React does after a form action", async () => {
    render(
      <form aria-label="Posao">
        <Select
          label="Prioritet"
          placeholder="Odaberite prioritet"
          value="urgent"
          onChange={() => {}}
        >
          <option value="normal">Normalno</option>
          <option value="urgent">Hitno</option>
        </Select>
      </form>,
    );
    const select = screen.getByLabelText("Prioritet");
    expect(select).toHaveValue("urgent");

    screen.getByRole<HTMLFormElement>("form").reset();
    await Promise.resolve();

    expect(select).toHaveValue("urgent");
  });
});
