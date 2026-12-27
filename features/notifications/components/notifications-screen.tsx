import { BellOff } from "lucide-react";
import { PageHeader } from "@/components/layout/page-header";
import { ActionButton } from "@/components/ui/action-button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDateTime } from "@/lib/format";
import { t } from "@/lib/i18n";
import { markAllNotificationsReadAction } from "../actions";
import { describeNotification } from "../describe";
import { listNotifications } from "../queries";

/** The notification list, the same for every role that receives notifications. */
export async function NotificationsScreen() {
  const notifications = await listNotifications();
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
          {notifications.map((notification) => (
            <li key={notification.id}>
              <Card className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p
                    className={
                      notification.readAt ? "text-slate-700" : "font-semibold text-slate-900"
                    }
                  >
                    {describeNotification(notification.type, notification.payload)}
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {formatDateTime(notification.createdAt)}
                  </p>
                </div>
                {notification.readAt ? null : (
                  <Badge tone="brand">{t("notifications.unread")}</Badge>
                )}
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
