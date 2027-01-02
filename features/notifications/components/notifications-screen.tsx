import { BellOff, ChevronRight } from "lucide-react";
import type { Route } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/format";
import { begin } from "@/lib/auth/session";
import { t } from "@/lib/i18n";
import { markAllNotificationsReadAction } from "../actions";
import {
  connectionNotificationPath,
  describeNotification,
  materialNotificationPath,
} from "../describe";
import { listNotifications, type NotificationItem } from "../queries";

/**
 * Where each role opens a job. An employee's page says so plainly when the job is no
 * longer in production: an old notification must not lead to "page not found".
 */
const JOB_PATH = {
  owner: "/vlasnik/poslovi",
  dentist: "/doktor/poslovi",
  employee: "/zaposlenik/poslovi",
} as const;

function NotificationText({ notification }: { notification: NotificationItem }) {
  return (
    <div className="min-w-0 flex-1">
      <p className={notification.readAt ? "text-slate-700" : "font-semibold text-slate-900"}>
        {describeNotification(notification.type, notification.payload, notification.patientName)}
      </p>
      <p className="mt-1 text-sm text-slate-600">{formatDateTime(notification.createdAt)}</p>
    </div>
  );
}

/**
 * The notification list, the same for every role that receives notifications. A
 * notification about a job is a link to that job, in the area of the role that reads it.
 */
/** Starts reading the notifications, beside the page's role check. */
export function preloadNotifications() {
  void begin(() => listNotifications());
}

export async function NotificationsScreen({ role }: { role: keyof typeof JOB_PATH | "admin" }) {
  const notifications = await listNotifications();
  // The system administrator's notifications are about accounts: none leads to a job.
  const jobPath = role === "admin" ? null : JOB_PATH[role];
  const hasUnread = notifications.some((notification) => notification.readAt === null);

  return (
    <>
      <PageHeader
        title={t("notifications.title")}
        action={
          hasUnread ? (
            <ActionButton action={markAllNotificationsReadAction}>
              {t("notifications.markAllRead")}
            </ActionButton>
          ) : null
        }
      />
      {notifications.length === 0 ? (
        <Card>
          <EmptyState icon={<BellOff />} title={t("notifications.empty")} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-2">
          {notifications.map((notification) => {
            const unread = notification.readAt ? null : (
              <Badge tone="brand">{t("notifications.unread")}</Badge>
            );
            // A job opens in the area of the role that reads it; a notification about a
            // connection opens where the connections are; one about materials, which
            // only the owner gets, opens the materials.
            const href =
              jobPath && notification.jobId
                ? `${jobPath}/${notification.jobId}`
                : (connectionNotificationPath(role, notification.type, notification.payload) ??
                  (role === "owner"
                    ? materialNotificationPath(notification.type, notification.payload)
                    : null));
            return (
              <li key={notification.id}>
                {href ? (
                  <Link
                    href={href as Route}
                    className="block rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
                  >
                    <Card className="flex min-h-16 items-center justify-between gap-3 hover:border-brand-300">
                      <NotificationText notification={notification} />
                      {unread}
                      <ChevronRight aria-hidden="true" className="size-6 shrink-0 text-slate-400" />
                    </Card>
                  </Link>
                ) : (
                  <Card className="flex items-start justify-between gap-3">
                    <NotificationText notification={notification} />
                    {unread}
                  </Card>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
