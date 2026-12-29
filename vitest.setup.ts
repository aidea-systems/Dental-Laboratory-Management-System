import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

afterEach(() => {
  cleanup();
  // A test that asks for the "node" environment has no document.
  if (typeof document !== "undefined") delete document.documentElement.dataset.modalOpen;
});

// jsdom does not implement the native <dialog> methods. This is the smallest stand-in that
// keeps the `open` attribute and the `close` event in step. Real behaviour (focus, Esc,
// top layer) is covered by the Playwright tests in a real browser.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    if (!this.hasAttribute("open")) return;
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}

// "server-only" throws when it is loaded outside a React Server environment, which is what
// keeps server modules out of the browser bundle. Unit tests run those modules on purpose.
vi.mock("server-only", () => ({}));
