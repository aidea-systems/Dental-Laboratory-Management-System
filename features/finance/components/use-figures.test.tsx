import { act, render, screen } from "@testing-library/react";
import { Activity } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { successState, type FormState } from "@/lib/validation/form-state";
import { useFigures } from "./use-figures";

function Section({ load, seconds }: { load: () => Promise<FormState<string>>; seconds: number }) {
  const figures = useFigures(load, "failed", seconds);
  return (
    <div>
      <button type="button" onClick={figures.open}>
        open
      </button>
      <p data-testid="figures">{figures.data ?? "closed"}</p>
    </div>
  );
}

const flush = () => act(async () => void (await Promise.resolve()));

describe("useFigures", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("holds nothing until it is opened", () => {
    const load = vi.fn(() => Promise.resolve(successState(undefined, "1.250,00")));
    render(<Section load={load} seconds={60} />);
    expect(screen.getByTestId("figures").textContent).toBe("closed");
    expect(load).not.toHaveBeenCalled();
  });

  it("closes by itself after the time without activity, and not before", async () => {
    const load = () => Promise.resolve(successState(undefined, "1.250,00"));
    render(<Section load={load} seconds={60} />);
    act(() => screen.getByText("open").click());
    await flush();
    expect(screen.getByTestId("figures").textContent).toBe("1.250,00");

    act(() => void vi.advanceTimersByTime(59_000));
    expect(screen.getByTestId("figures").textContent).toBe("1.250,00");
    act(() => void vi.advanceTimersByTime(1_000));
    expect(screen.getByTestId("figures").textContent).toBe("closed");
  });

  it("starts the time again when the person presses a key or the screen", async () => {
    const load = () => Promise.resolve(successState(undefined, "1.250,00"));
    render(<Section load={load} seconds={60} />);
    act(() => screen.getByText("open").click());
    await flush();

    act(() => void vi.advanceTimersByTime(50_000));
    act(() => void window.dispatchEvent(new Event("keydown")));
    act(() => void vi.advanceTimersByTime(50_000));
    expect(screen.getByTestId("figures").textContent).toBe("1.250,00");
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId("figures").textContent).toBe("closed");
  });

  it("does not count a mouse that only moves", async () => {
    const load = () => Promise.resolve(successState(undefined, "1.250,00"));
    render(<Section load={load} seconds={60} />);
    act(() => screen.getByText("open").click());
    await flush();

    act(() => void vi.advanceTimersByTime(50_000));
    act(() => void window.dispatchEvent(new Event("pointermove")));
    act(() => void vi.advanceTimersByTime(10_000));
    expect(screen.getByTestId("figures").textContent).toBe("closed");
  });

  it("forgets the figures when the page is left", async () => {
    const load = () => Promise.resolve(successState(undefined, "1.250,00"));
    // Next.js hides a page that is left and shows the same one again on the way back.
    const page = (mode: "visible" | "hidden") => (
      <Activity mode={mode}>
        <Section load={load} seconds={60} />
      </Activity>
    );
    const view = render(page("visible"));
    act(() => screen.getByText("open").click());
    await flush();
    expect(screen.getByTestId("figures").textContent).toBe("1.250,00");
    view.rerender(page("hidden"));
    view.rerender(page("visible"));
    expect(screen.getByTestId("figures").textContent).toBe("closed");
  });
});
