import { CircleAlert, CircleCheck } from "lucide-react";
import type { FormState } from "@/lib/validation/form-state";
import { cn } from "@/lib/utils/cn";

/**
 * The sentence a Server Action sends back, shown inside the form (or the dialog) it
 * belongs to. Errors are announced to screen readers at once.
 */
export function FormMessage({
  state,
  className,
}: {
  state: Pick<FormState<unknown>, "status" | "message">;
  className?: string;
}) {
  if (!state.message || state.status === "idle") return null;
  const isError = state.status === "error";
  const Icon = isError ? CircleAlert : CircleCheck;

  return (
    <p
      role={isError ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2 rounded-xl border px-4 py-3 text-sm",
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
