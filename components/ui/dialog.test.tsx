import { fireEvent, render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it, vi } from "vitest";
import { BottomSheet } from "./bottom-sheet";
import { ConfirmDialog, Dialog } from "./dialog";

// jsdom has no native <dialog>; vitest.setup.ts provides showModal() and close().
// Focus trapping, Esc and the top layer are checked in tests/e2e against a real browser.

function nativeDialog(): HTMLDialogElement {
  const dialog = document.querySelector("dialog");
  if (!dialog) throw new Error("No <dialog> rendered");
  return dialog;
}

describe("Dialog", () => {
  it("stays closed until asked to open", () => {
    render(<Dialog open={false} onClose={() => {}} title="Naslov" />);
    expect(nativeDialog()).not.toHaveAttribute("open");
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
  });

  it("opens as a modal, named by its title and described by its text", () => {
    render(<Dialog open onClose={() => {}} title="Arhivirati posao?" description="Opis radnje." />);
    const dialog = screen.getByRole("dialog", { name: "Arhivirati posao?" });
    expect(dialog).toHaveAttribute("open");
    expect(dialog).toHaveAccessibleDescription("Opis radnje.");
  });

  it("locks page scrolling while open and releases it when closed", () => {
    const { rerender } = render(<Dialog open onClose={() => {}} title="Naslov" />);
    expect(document.documentElement.dataset.modalOpen).toBe("true");

    rerender(<Dialog open={false} onClose={() => {}} title="Naslov" />);
    expect(nativeDialog()).not.toHaveAttribute("open");
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
  });

  it("does not report a close that the parent itself asked for", () => {
    const onClose = vi.fn();
    const { rerender } = render(<Dialog open onClose={onClose} title="Naslov" />);
    rerender(<Dialog open={false} onClose={onClose} title="Naslov" />);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("releases the scroll lock when removed while open", () => {
    const { unmount } = render(<Dialog open onClose={() => {}} title="Naslov" />);
    unmount();
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
  });

  it("keeps the lock until the last of two open dialogs closes", () => {
    const first = render(<Dialog open onClose={() => {}} title="Prvi" />);
    const second = render(<Dialog open onClose={() => {}} title="Drugi" />);
    first.unmount();
    expect(document.documentElement.dataset.modalOpen).toBe("true");
    second.unmount();
    expect(document.documentElement.dataset.modalOpen).toBeUndefined();
  });

  it("asks to close from the close button", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Naslov" />);
    fireEvent.click(screen.getByRole("button", { name: "Zatvori" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks to close on Esc or the back button", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Naslov" />);
    fireEvent(nativeDialog(), new Event("cancel", { cancelable: true }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("asks to close on a tap outside the panel, but not on a tap inside it", () => {
    const onClose = vi.fn();
    render(
      <Dialog open onClose={onClose} title="Naslov">
        <p>Sadržaj</p>
      </Dialog>,
    );
    fireEvent.click(screen.getByText("Sadržaj"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(nativeDialog());
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("cannot be dismissed when dismissible is false", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Spremanje" dismissible={false} />);
    expect(screen.queryByRole("button", { name: "Zatvori" })).not.toBeInTheDocument();
    fireEvent(nativeDialog(), new Event("cancel", { cancelable: true }));
    fireEvent.click(nativeDialog());
    expect(onClose).not.toHaveBeenCalled();
  });

  it("tells the parent when the browser closes the dialog by itself", () => {
    const onClose = vi.fn();
    render(<Dialog open onClose={onClose} title="Naslov" />);
    nativeDialog().close();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("stays open through React StrictMode's repeated effects", () => {
    const onClose = vi.fn();
    render(
      <StrictMode>
        <Dialog open onClose={onClose} title="Naslov" />
      </StrictMode>,
    );
    expect(nativeDialog()).toHaveAttribute("open");
    expect(document.documentElement.dataset.modalOpen).toBe("true");
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe("BottomSheet", () => {
  it("shows its content and action buttons", () => {
    render(
      <BottomSheet open onClose={() => {}} title="Završi fazu" footer={<button>Završi</button>}>
        <p>Napomena</p>
      </BottomSheet>,
    );
    expect(screen.getByRole("dialog", { name: "Završi fazu" })).toHaveAttribute("open");
    expect(screen.getByText("Napomena")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Završi" })).toBeInTheDocument();
  });
});

describe("ConfirmDialog", () => {
  it("names the action on the confirm button and confirms once", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={onConfirm}
        title="Arhivirati posao JOB-0001?"
        confirmLabel="Arhiviraj posao"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Arhiviraj posao" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
  });

  it("cancels with the default Croatian label", () => {
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        onClose={onClose}
        onConfirm={() => {}}
        title="Arhivirati posao?"
        confirmLabel="Arhiviraj posao"
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Odustani" }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("cannot be closed or confirmed twice while saving", () => {
    const onConfirm = vi.fn();
    const onClose = vi.fn();
    render(
      <ConfirmDialog
        open
        loading
        onClose={onClose}
        onConfirm={onConfirm}
        title="Arhivirati posao?"
        confirmLabel="Arhiviraj posao"
      />,
    );
    expect(screen.getByRole("button", { name: "Arhiviraj posao" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Odustani" })).toBeDisabled();
    expect(screen.queryByRole("button", { name: "Zatvori" })).not.toBeInTheDocument();
    fireEvent(nativeDialog(), new Event("cancel", { cancelable: true }));
    expect(onClose).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
