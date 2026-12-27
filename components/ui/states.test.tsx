import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Badge } from "./badge";
import { Card, CardTitle } from "./card";
import { EmptyState } from "./empty-state";
import { ErrorState } from "./error-state";
import { LoadingState, Spinner } from "./spinner";

describe("EmptyState", () => {
  it("has a Croatian default title", () => {
    render(<EmptyState />);
    expect(screen.getByText("Ovdje još nema ničega")).toBeInTheDocument();
  });

  it("says what is missing and offers the next step", () => {
    render(
      <EmptyState
        title="Nemate dodijeljenih poslova"
        description="Posao možete preuzeti na kartici Dostupni poslovi."
        action={<button>Dostupni poslovi</button>}
      />,
    );
    expect(screen.getByText("Nemate dodijeljenih poslova")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Dostupni poslovi" })).toBeInTheDocument();
  });
});

describe("ErrorState", () => {
  it("says what happened and what to do, in Croatian", () => {
    render(<ErrorState />);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent("Podaci se nisu učitali");
    expect(alert).toHaveTextContent("Provjerite internetsku vezu i pokušajte ponovno.");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("offers a retry when one is possible", () => {
    const onRetry = vi.fn();
    render(<ErrorState onRetry={onRetry} />);
    fireEvent.click(screen.getByRole("button", { name: "Pokušaj ponovno" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe("loading", () => {
  it("LoadingState shows a visible label", () => {
    render(<LoadingState />);
    expect(screen.getByRole("status")).toHaveTextContent("Učitavanje…");
  });

  it("Spinner has a label for screen readers", () => {
    render(<Spinner label="Spremanje…" />);
    expect(screen.getByRole("status")).toHaveTextContent("Spremanje…");
  });
});

describe("Badge and Card", () => {
  it("Badge always carries text, so status is never colour alone", () => {
    render(<Badge tone="danger">Hitno</Badge>);
    expect(screen.getByText("Hitno")).toHaveClass("text-red-900");
  });

  it("Card renders a titled panel", () => {
    render(
      <Card>
        <CardTitle>JOB-0001</CardTitle>
      </Card>,
    );
    expect(screen.getByRole("heading", { name: "JOB-0001" })).toBeInTheDocument();
  });
});
