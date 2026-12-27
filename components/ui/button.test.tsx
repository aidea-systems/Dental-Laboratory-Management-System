import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button, buttonClasses } from "./button";

describe("Button", () => {
  it("is type=button by default, so it never submits a form by accident", () => {
    render(<Button>Spremi</Button>);
    expect(screen.getByRole("button", { name: "Spremi" })).toHaveAttribute("type", "button");
  });

  it("can be a submit button", () => {
    render(<Button type="submit">Spremi</Button>);
    expect(screen.getByRole("button", { name: "Spremi" })).toHaveAttribute("type", "submit");
  });

  it("calls onClick", () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Preuzmi</Button>);
    fireEvent.click(screen.getByRole("button", { name: "Preuzmi" }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("blocks further taps while loading", () => {
    const onClick = vi.fn();
    render(
      <Button loading onClick={onClick}>
        Završi fazu
      </Button>,
    );
    const button = screen.getByRole("button", { name: "Završi fazu" });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute("aria-busy", "true");
    fireEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("is at least 48 px tall by default", () => {
    render(<Button>Spremi</Button>);
    expect(screen.getByRole("button", { name: "Spremi" })).toHaveClass("min-h-12");
  });

  it("lets a caller override classes", () => {
    render(<Button className="mt-4">Spremi</Button>);
    expect(screen.getByRole("button", { name: "Spremi" })).toHaveClass("mt-4");
  });
});

describe("buttonClasses", () => {
  it("styles other elements, such as links, like a button", () => {
    expect(buttonClasses({ variant: "danger", fullWidth: true })).toContain("bg-red-700");
    expect(buttonClasses({ variant: "danger", fullWidth: true })).toContain("w-full");
    expect(buttonClasses()).toContain("bg-brand-700");
  });
});
