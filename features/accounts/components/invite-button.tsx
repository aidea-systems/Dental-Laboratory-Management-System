"use client";

import { UserPlus } from "lucide-react";
import { useState } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "@/components/ui/button";
import type { LaboratoryOption } from "@/features/laboratories/queries";
import type { ClinicOption } from "../queries";
import type { InvitableRole } from "../schemas";
import type { InvitationLink } from "../types";
import { InvitationLinkDialog } from "./invitation-link-dialog";
import { InviteDialog } from "./invite-dialog";

/** Opens the invitation form, then shows the link it produced. */
export function InviteButton({
  clinics,
  roles,
  laboratories,
  label,
  variant = "primary",
  size,
}: {
  /** The system administrator's only: the clinics a dentist can be invited into. */
  clinics?: ClinicOption[];
  roles?: readonly InvitableRole[];
  /** The system administrator's only: the laboratories to choose from. */
  laboratories?: LaboratoryOption[];
  label: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
}) {
  const [step, setStep] = useState<"closed" | "form" | InvitationLink>("closed");

  return (
    <>
      <Button
        variant={variant}
        size={size}
        icon={<UserPlus aria-hidden="true" className="size-5" />}
        onClick={() => setStep("form")}
      >
        {label}
      </Button>
      {step === "form" ? (
        <InviteDialog
          clinics={clinics}
          roles={roles}
          laboratories={laboratories}
          onClose={() => setStep("closed")}
          onCreated={(link) => setStep(link)}
        />
      ) : null}
      {typeof step === "object" ? (
        <InvitationLinkDialog link={step} onClose={() => setStep("closed")} />
      ) : null}
    </>
  );
}
