"use client";

import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { formatDate } from "@/lib/format";
import { t } from "@/lib/i18n";
import { renewInvitationAction, revokeInvitationAction } from "../actions";
import type { InvitationItem, InvitationState } from "../queries";
import type { InvitationLink } from "../types";
import { InvitationLinkDialog } from "./invitation-link-dialog";

const STATE_TONE: Record<InvitationState, BadgeTone> = {
  open: "success",
  expired: "warning",
  used: "neutral",
  revoked: "neutral",
};

export function InvitationsList({
  invitations,
  laboratoryNames,
  renewsDentists = false,
}: {
  invitations: InvitationItem[];
  /** The system administrator's list only: the name of each laboratory. */
  laboratoryNames?: Record<string, string>;
  /**
   * The system administrator's list only. A new link is a new invitation, and a
   * dentist's is the administrator's to give: an owner can still revoke one made while
   * laboratories invited dentists, and gets no new link for it (the database refuses).
   */
  renewsDentists?: boolean;
}) {
  const [link, setLink] = useState<InvitationLink | null>(null);

  return (
    <>
      <ul className="flex flex-col gap-3">
        {invitations.map((invitation) => {
          const unused = invitation.state === "open" || invitation.state === "expired";
          const renews = renewsDentists || invitation.role !== "dentist";

          return (
            <li key={invitation.id}>
              <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="truncate text-lg font-semibold text-slate-900">
                    {invitation.fullName}
                  </p>
                  <p className="truncate text-slate-700">{invitation.email}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <Badge tone="info">{t(`roles.${invitation.role}`)}</Badge>
                    <Badge tone={STATE_TONE[invitation.state]}>
                      {t(`invitations.state.${invitation.state}`)}
                    </Badge>
                    {invitation.clinicName ? (
                      <span className="text-sm text-slate-600">{invitation.clinicName}</span>
                    ) : null}
                    {invitation.laboratoryId && laboratoryNames?.[invitation.laboratoryId] ? (
                      <span className="text-sm text-slate-600">
                        {laboratoryNames[invitation.laboratoryId]}
                      </span>
                    ) : null}
                  </div>
                  {invitation.state === "open" ? (
                    <p className="mt-1 text-sm text-slate-600">
                      {t("invitations.expires", { date: formatDate(invitation.expiresAt) })}
                    </p>
                  ) : null}
                </div>

                {unused ? (
                  <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                    {renews ? (
                      <ActionButton<InvitationLink>
                        action={renewInvitationAction.bind(null, invitation.id)}
                        onSuccess={(state) => {
                          if (state.data) setLink(state.data);
                        }}
                      >
                        {t("invitations.renew")}
                      </ActionButton>
                    ) : null}
                    <ActionButton
                      action={revokeInvitationAction.bind(null, invitation.id)}
                      successMessage={t("invitations.revoked")}
                      confirm={{
                        title: t("invitations.revokeTitle", { name: invitation.fullName }),
                        description: t("invitations.revokeDescription"),
                        confirmLabel: t("invitations.revokeConfirm"),
                        tone: "danger",
                      }}
                    >
                      {t("invitations.revoke")}
                    </ActionButton>
                  </div>
                ) : null}
              </Card>
            </li>
          );
        })}
      </ul>
      {link ? <InvitationLinkDialog link={link} onClose={() => setLink(null)} /> : null}
    </>
  );
}
