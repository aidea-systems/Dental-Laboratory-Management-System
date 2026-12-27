"use client";

import { CircleAlert, CircleCheck, Info, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils/cn";

export type ToastTone = "success" | "error" | "info";

interface ToastMessage {
  id: number;
  tone: ToastTone;
  title: string;
  description?: string;
}

export interface ToastApi {
  /** "Spremljeno." Confirms that something worked. */
  success: (title: string, description?: string) => void;
  /** Says what happened and what to do. Stays on screen longer. */
  error: (title: string, description?: string) => void;
  info: (title: string, description?: string) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const MAX_VISIBLE = 3;

const durationMs: Record<ToastTone, number> = {
  success: 4000,
  info: 5000,
  error: 8000,
};

const toneClasses: Record<ToastTone, { card: string; icon: string }> = {
  success: { card: "border-green-300", icon: "text-green-700" },
  error: { card: "border-red-300", icon: "text-red-700" },
  info: { card: "border-slate-300", icon: "text-slate-600" },
};

const icons = { success: CircleCheck, error: CircleAlert, info: Info };

let nextToastId = 1;

/**
 * Short messages that appear at the top of the screen and leave by themselves.
 * Mounted once in the root layout. Read it with `useToast()`.
 *
 * A toast is hidden behind an open dialog or bottom sheet, so show errors that happen
 * inside one as text in the dialog itself.
 */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const dismiss = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const api = useMemo<ToastApi>(() => {
    function show(tone: ToastTone, title: string, description?: string) {
      const id = nextToastId++;
      setToasts((current) => [...current, { id, tone, title, description }].slice(-MAX_VISIBLE));
    }
    return {
      success: (title, description) => show("success", title, description),
      error: (title, description) => show("error", title, description),
      info: (title, description) => show("info", title, description),
    };
  }, []);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 top-0 z-50 flex flex-col items-center gap-2 p-4 sm:items-end"
      >
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onDismiss={dismiss} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used inside <ToastProvider>.");
  return api;
}

function ToastCard({ toast, onDismiss }: { toast: ToastMessage; onDismiss: (id: number) => void }) {
  const { id, tone, title, description } = toast;

  useEffect(() => {
    const timer = window.setTimeout(() => onDismiss(id), durationMs[tone]);
    return () => window.clearTimeout(timer);
  }, [id, tone, onDismiss]);

  const Icon = icons[tone];

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "pointer-events-auto flex w-full max-w-sm items-start gap-3 rounded-2xl border bg-white",
        "p-4 text-slate-900 shadow-lg motion-safe:animate-pop-in",
        toneClasses[tone].card,
      )}
    >
      <Icon className={cn("mt-0.5 size-5 shrink-0", toneClasses[tone].icon)} aria-hidden="true" />
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{title}</p>
        {description ? <p className="mt-0.5 text-sm text-slate-600">{description}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => onDismiss(id)}
        aria-label={t("common.close")}
        className={cn(
          "-m-3 inline-flex size-12 shrink-0 items-center justify-center rounded-full",
          "text-slate-500 hover:bg-slate-100 active:bg-slate-200",
          "focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-brand-700",
        )}
      >
        <X className="size-5" aria-hidden="true" />
      </button>
    </div>
  );
}
