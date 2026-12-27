import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider, useToast } from "./toast";

function Trigger() {
  const toast = useToast();
  return (
    <>
      <button onClick={() => toast.success("Spremljeno.")}>uspjeh</button>
      <button onClick={() => toast.error("Spremanje nije uspjelo.", "Pokušajte ponovno.")}>
        greška
      </button>
      <button onClick={() => toast.info("Obavijest")}>info</button>
    </>
  );
}

function renderWithToasts() {
  render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  );
}

describe("toasts", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows a success message and removes it by itself", () => {
    renderWithToasts();
    fireEvent.click(screen.getByRole("button", { name: "uspjeh" }));
    expect(screen.getByRole("status")).toHaveTextContent("Spremljeno.");

    act(() => vi.advanceTimersByTime(4000));
    expect(screen.queryByText("Spremljeno.")).not.toBeInTheDocument();
  });

  it("announces an error as an alert and keeps it longer", () => {
    renderWithToasts();
    fireEvent.click(screen.getByRole("button", { name: "greška" }));
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Spremanje nije uspjelo.");
    expect(alert).toHaveTextContent("Pokušajte ponovno.");

    act(() => vi.advanceTimersByTime(4000));
    expect(screen.getByRole("alert")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(4000));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("can be closed by hand", () => {
    renderWithToasts();
    fireEvent.click(screen.getByRole("button", { name: "info" }));
    fireEvent.click(screen.getByRole("button", { name: "Zatvori" }));
    expect(screen.queryByText("Obavijest")).not.toBeInTheDocument();
  });

  it("shows at most three messages at once", () => {
    renderWithToasts();
    const button = screen.getByRole("button", { name: "uspjeh" });
    for (let tap = 0; tap < 5; tap += 1) fireEvent.click(button);
    expect(screen.getAllByRole("status")).toHaveLength(3);
  });

  it("explains itself when used outside the provider", () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Trigger />)).toThrow("useToast must be used inside <ToastProvider>.");
    quiet.mockRestore();
  });
});
