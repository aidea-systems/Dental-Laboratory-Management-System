"use client";

import { useState } from "react";
import { ActionButton } from "@/components/ui/action-button";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { AccountStatus } from "@/lib/auth/routes";
import { t } from "@/lib/i18n";
import { setJobCreationAction, setUserActiveAction } from "../actions";
import type { ClinicOption, UserAccount } from "../queries";
import { ApproveDialog } from "./approve-dialog";

const STATUS_TONE: Record<AccountStatus, BadgeTone> = {
  active: "success",
  pending: "warning",
  rejected: "danger",
  deactivated: "neutral",
};

/** Every account, with the one action that fits its state. */
export function UsersList({
  users,
  clinics,
  currentUserId,
  viewer = "owner",
  laboratoryNames,
}: {
  users: UserAccount[];
  clinics: ClinicOption[];
  currentUserId: string;
  /**
   * The system administrator's list only: the name of each laboratory, shown with its
   * people. An owner's list is one laboratory's and names none.
   */
  laboratoryNames?: Record<string, string>;
  /** The system administrator may deactivate an owner; an owner may not. */
  viewer?: "owner" | "admin";
}) {
  const [approving, setApproving] = useState<UserAccount | null>(null);

  return (
    <>
      <ul className="flex flex-col gap-3">
        {users.map((user) => {
          const isSelf = user.id === currentUserId;
          const canToggle =
            !isSelf && user.role !== "admin" && (viewer === "admin" || user.role !== "owner");

          return (
            <li key={user.id}>
              <Card className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="flex flex-wrap items-center gap-2 text-lg font-semibold text-slate-900">
                    <span className="truncate">{user.fullName}</span>
                    {isSelf ? <Badge tone="brand">{t("users.you")}</Badge> : null}
                  </p>
                  <p className="truncate text-slate-700">{user.email}</p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Badge tone="info">{t(`roles.${user.role}`)}</Badge>
                    <Badge tone={STATUS_TONE[user.status]}>{t(`status.${user.status}`)}</Badge>
                    {user.canCreateJobs ? (
                      <Badge tone="brand">{t("users.jobCreation.badge")}</Badge>
                    ) : null}
                    {user.laboratoryId && laboratoryNames?.[user.laboratoryId] ? (
                      <span className="text-sm text-slate-600">
                        {laboratoryNames[user.laboratoryId]}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                  {/* The owner's alone: a senior employee opens jobs when the owner is away. */}
                  {viewer === "owner" && user.role === "employee" && user.status === "active" ? (
                    <ActionButton
                      key={user.canCreateJobs ? "take" : "give"}
                      action={setJobCreationAction.bind(null, user.id, !user.canCreateJobs)}
                      successMessage={
                        user.canCreateJobs
                          ? t("users.jobCreation.taken")
                          : t("users.jobCreation.given")
                      }
                    >
                      {user.canCreateJobs
                        ? t("users.jobCreation.take")
                        : t("users.jobCreation.give")}
                      <span className="sr-only">{` ${user.fullName}`}</span>
                    </ActionButton>
                  ) : null}
                  {canToggle && user.status === "active" ? (
                    <ActionButton
                      action={setUserActiveAction.bind(null, user.id, false)}
                      successMessage={t("users.deactivated")}
                      confirm={{
                        title: t("users.deactivateTitle", { name: user.fullName }),
                        description: t("users.deactivateDescription"),
                        confirmLabel: t("users.deactivateConfirm"),
                        tone: "danger",
                      }}
                    >
                      {t("users.deactivate")}
                    </ActionButton>
                  ) : null}
                  {canToggle && user.status === "deactivated" ? (
                    <ActionButton
                      action={setUserActiveAction.bind(null, user.id, true)}
                      successMessage={t("users.activated")}
                    >
                      {t("users.activate")}
                    </ActionButton>
                  ) : null}
                  {user.role === "dentist" &&
                  (user.status === "pending" || user.status === "rejected") ? (
                    <Button variant="secondary" onClick={() => setApproving(user)}>
                      {t("users.approve")}
                    </Button>
                  ) : null}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
      {approving ? (
        <ApproveDialog candidate={approving} clinics={clinics} onClose={() => setApproving(null)} />
      ) : null}
    </>
  );
}
