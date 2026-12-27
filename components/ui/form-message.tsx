"use client";

import { CircleAlert, CircleCheck } from "lucide-react";
import { useEffect, useRef } from "react";
import type { FormState } from "@/lib/validation/form-state";
import { cn } from "@/lib/utils/cn";

/**
 * The sentence a Server Action sends back, shown inside the form (or the dialog) it
 * belongs to. Errors are announced to screen readers at once.
 *
 * With `reveal`, an error also scrolls itself into view. Use it in a form longer than a
 * phone screen, where the button is at the bottom and the message at the top: without it,
 * pressing the button seems to do nothing. Pass the state object of the action itself, so
 * that the same sentence coming back a second time is shown again.
 */
export function FormMessage({
  state,
  className,
  reveal = false,
}: {
  state: Pick<FormState<unknown>, "status" | "message">;
  className?: string;
  reveal?: boolean;
}) {
  const message = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (reveal && state.status === "error") message.current?.scrollIntoView({ block: "nearest" });
  }, [reveal, state]);

  if (!state.message || state.status === "idle") return null;
  const isError = state.status === "error";
  const Icon = isError ? CircleAlert : CircleCheck;

  return (
    <p
      ref={message}
      role={isError ? "alert" : "status"}
      className={cn(
        // The margin keeps the message clear of the bar fixed to the top of the page.
        "flex scroll-mt-20 items-start gap-2 rounded-xl border px-4 py-3 text-sm",
        isError
          ? "border-red-300 bg-red-50 text-red-900"
          : "border-green-300 bg-green-50 text-green-900",
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <span>{state.message}</span>
    </p>
  );
}
