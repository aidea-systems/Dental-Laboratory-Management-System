import { cn } from "@/lib/utils/cn";

/**
 * The name of a job in a list or at the top of its page (the owner, 2027-01-01): the
 * patient, with the job's number small beside it, so that two jobs of one patient can be
 * told apart and a number said on the phone can be found. A job without a patient's name
 * is called by its number.
 */
export function JobTitle({
  number,
  patientName,
  className,
}: {
  number: string;
  patientName?: string | null;
  /** The look of the name itself. */
  className?: string;
}) {
  if (!patientName) return <span className={className}>{number}</span>;
  return (
    <>
      <span className={cn("break-words", className)}>{patientName}</span>{" "}
      <span className="text-sm font-normal whitespace-nowrap text-slate-600">{number}</span>
    </>
  );
}
