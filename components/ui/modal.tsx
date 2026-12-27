"use client";

import { X } from "lucide-react";
import {
  useId,
  useLayoutEffect,
  useRef,
  type MouseEvent,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

/**
 * Shared base for Dialog and BottomSheet, built on the native <dialog> element.
 * The browser provides the focus trap, focus return, Esc, the Android back button and the
 * backdrop. This file only keeps the element in step with the `open` prop.
 *
 * Do not use this file directly: use `Dialog` or `BottomSheet`.
 */

let openModalCount = 0;

function lockPageScroll() {
  openModalCount += 1;
  document.documentElement.dataset.modalOpen = "true";
}

function unlockPageScroll() {
  openModalCount = Math.max(0, openModalCount - 1);
  if (openModalCount === 0) delete document.documentElement.dataset.modalOpen;
}

export interface ModalProps {
  open: boolean;
  /** Called when the user asks to close: close button, Esc, back button or a tap outside. */
  onClose: () => void;
  title: string;
  description?: string;
  children?: ReactNode;
  /**
   * Action buttons, main action first. On a phone they stack with the main action on top;
   * on a wide screen the main action sits on the right.
   */
  footer?: ReactNode;
  /**
   * When false there is no close button, and Esc or a tap outside do nothing.
   * Use it while an action is being saved.
   */
  dismissible?: boolean;
  className?: string;
}

interface ModalBaseProps extends ModalProps {
  variant: "dialog" | "sheet";
}

const variantClasses: Record<ModalBaseProps["variant"], string> = {
  dialog:
    "m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-md rounded-2xl " +
    "motion-safe:animate-pop-in",
  sheet:
    "mx-auto mt-auto mb-0 max-h-[90dvh] w-full max-w-full rounded-t-3xl " +
    "pb-[env(safe-area-inset-bottom)] motion-safe:animate-sheet-up " +
    "sm:m-auto sm:max-h-[calc(100dvh-2rem)] sm:w-[calc(100%-2rem)] sm:max-w-lg " +
    "sm:rounded-2xl sm:pb-0 sm:motion-safe:animate-pop-in",
};

export function Modal({
  variant,
  open,
  onClose,
  title,
  description,
  children,
  footer,
  dismissible = true,
  className,
}: ModalBaseProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closedByEffect = useRef(false);
  const titleId = useId();
  const descriptionId = useId();

  // Next.js hides a route instead of unmounting it when the user navigates away (Cache
  // Components). A native dialog left open inside a hidden route would keep the whole page
  // inert, so the cleanup closes it. It also runs when `open` turns false and on unmount.
  // If the user comes back while `open` is still true, the dialog opens again.
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !open) return;

    if (!dialog.open) dialog.showModal();
    lockPageScroll();

    return () => {
      unlockPageScroll();
      if (dialog.open) {
        closedByEffect.current = true;
        dialog.close();
      }
    };
  }, [open]);

  // Esc and the Android back button. Closing is always decided by the parent through `open`.
  function handleCancel(event: SyntheticEvent<HTMLDialogElement>) {
    event.preventDefault();
    if (dismissible) onClose();
  }

  // The browser can close a dialog by itself (for example Esc pressed twice in Chrome).
  // Tell the parent, so `open` never disagrees with what is on screen.
  function handleNativeClose() {
    if (closedByEffect.current) {
      closedByEffect.current = false;
      return;
    }
    onClose();
  }

  // The backdrop belongs to the <dialog> element itself, so a click whose target is the
  // dialog (and not something inside it) landed outside the panel.
  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (dismissible && event.target === event.currentTarget) onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={description ? descriptionId : undefined}
      onCancel={handleCancel}
      onClose={handleNativeClose}
      onClick={handleBackdropClick}
      className={cn(
        "flex-col overflow-hidden bg-white p-0 text-slate-900 shadow-2xl open:flex",
        "backdrop:bg-slate-900/50 motion-safe:backdrop:animate-fade-in",
        variantClasses[variant],
        className,
      )}
    >
      {variant === "sheet" ? (
        <div
          className="mx-auto mt-2.5 h-1.5 w-10 shrink-0 rounded-full bg-slate-300 sm:hidden"
          aria-hidden="true"
        />
      ) : null}

      <div className="flex shrink-0 items-start gap-3 px-5 pt-5">
        <div className="min-w-0 flex-1">
          <h2 id={titleId} className="text-lg font-semibold text-balance">
            {title}
          </h2>
          {description ? (
            <p id={descriptionId} className="mt-1 text-slate-600">
              {description}
            </p>
          ) : null}
        </div>
        {dismissible ? (
          <button
            type="button"
            onClick={onClose}
            aria-label={t("common.close")}
            className={cn(
              "-mt-2.5 -mr-2.5 inline-flex size-12 shrink-0 items-center justify-center",
              "rounded-full text-slate-500 hover:bg-slate-100 active:bg-slate-200",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700",
            )}
          >
            <X className="size-6" aria-hidden="true" />
          </button>
        ) : null}
      </div>

      {children ? (
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-3 pb-1">{children}</div>
      ) : null}

      {footer ? (
        <div className="flex shrink-0 flex-col gap-2 px-5 pt-4 sm:flex-row-reverse [&>*]:w-full sm:[&>*]:w-auto">
          {footer}
        </div>
      ) : null}

      <div className="h-5 shrink-0" aria-hidden="true" />
    </dialog>
  );
}
