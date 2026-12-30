import type { Metadata } from "next";
import { io } from "next/cache";
import Link from "next/link";
import { Suspense } from "react";
import { FormMessage } from "@/components/ui/form-message";
import { LoadingState } from "@/components/ui/spinner";
import { acceptInvitationAction } from "@/features/auth/actions";
import { toClinicKind, type ClinicKind } from "@/features/clinics/kind";
import { AcceptInvitationForm } from "@/features/auth/components/accept-invitation-form";
import { AuthCard, authLinkClasses } from "@/features/auth/components/auth-card";
import { LogoutButton } from "@/features/auth/components/logout-button";
import { hashInvitationToken, looksLikeInvitationToken } from "@/lib/auth/invitation-token";
import { getSessionUser } from "@/lib/auth/session";
import { t, tk } from "@/lib/i18n";
import { createAdminClient } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: t("auth.invitation.title") };

export default function InvitationPage({ params }: PageProps<"/pozivnica/[token]">) {
  return (
    <Suspense
      fallback={
        <AuthCard title={t("auth.invitation.title")}>
          <LoadingState />
        </AuthCard>
      }
    >
      <Invitation params={params} />
    </Suspense>
  );
}

type Lookup =
  | {
      kind: "valid";
      email: string;
      fullName: string;
      phone: string;
      role: string;
      clinicName: string | null;
      clinicKind: ClinicKind;
    }
  | { kind: "problem"; message: string };

async function lookUp(token: string): Promise<Lookup> {
  if (!looksLikeInvitationToken(token)) {
    return { kind: "problem", message: t("auth.invitation.notFound") };
  }
  try {
    // Server-only, with the secret key: the visitor is not signed in, and the invitation
    // table is closed to everyone but the owner.
    const admin = createAdminClient();
    const { data, error } = await admin.rpc("get_invitation", {
      p_token_hash: hashInvitationToken(token),
    });
    if (error) throw new Error(error.message);

    const found = data[0];
    if (!found) return { kind: "problem", message: t("auth.invitation.notFound") };
    if (found.state === "used") return { kind: "problem", message: t("auth.invitation.used") };
    if (found.state === "revoked")
      return { kind: "problem", message: t("auth.invitation.revoked") };
    if (found.state !== "valid") return { kind: "problem", message: t("auth.invitation.expired") };

    return {
      kind: "valid",
      email: found.email,
      fullName: found.full_name,
      phone: found.phone ?? "",
      // An invitation to a partner laboratory says so: "Partnerski laboratorij".
      role: tk(toClinicKind(found.clinic_kind), `roles.${found.role}`),
      clinicName: found.clinic_name,
      clinicKind: toClinicKind(found.clinic_kind),
    };
  } catch (error) {
    console.error("Invitation lookup failed:", error instanceof Error ? error.message : error);
    return { kind: "problem", message: t("errors.unavailable") };
  }
}

async function Invitation({ params }: Pick<PageProps<"/pozivnica/[token]">, "params">) {
  const { token } = await params;
  // Request time only. Without this, a prerender pass would start the lookup, cancel it,
  // and the cancelled request would be mistaken for "the service is down".
  await io();
  const invitation = await lookUp(token);

  if (invitation.kind === "problem") {
    return (
      <AuthCard
        title={t("auth.invitation.invalidTitle")}
        footer={
          <Link href="/prijava" className={authLinkClasses}>
            {t("auth.invitation.toLogin")}
          </Link>
        }
      >
        <FormMessage state={{ status: "error", message: invitation.message }} />
      </AuthCard>
    );
  }

  // Someone else is signed in on this device (often the owner trying out the link).
  const current = await getSessionUser().catch(() => null);
  if (current) {
    return (
      <AuthCard title={t("auth.invitation.title")}>
        <div className="flex flex-col gap-4">
          <p className="text-slate-700">
            {t("auth.invitation.signedIn", { name: current.fullName || current.email })}
          </p>
          <LogoutButton fullWidth />
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title={t("auth.invitation.welcome", { name: invitation.fullName })}
      subtitle={t("auth.invitation.intro")}
    >
      <ul className="mb-6 flex flex-col gap-1 text-sm text-slate-700">
        <li>{t("auth.invitation.role", { role: invitation.role })}</li>
        {invitation.clinicName ? (
          <li>
            {tk(invitation.clinicKind, "auth.invitation.clinic", {
              clinic: invitation.clinicName,
            })}
          </li>
        ) : null}
        <li>{t("auth.invitation.email", { email: invitation.email })}</li>
      </ul>
      <AcceptInvitationForm
        action={acceptInvitationAction.bind(null, token)}
        fullName={invitation.fullName}
        phone={invitation.phone}
      />
    </AuthCard>
  );
}
