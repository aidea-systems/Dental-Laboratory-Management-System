import type { Metadata } from "next";
import {
  NotificationsScreen,
  preloadNotifications,
} from "@/features/notifications/components/notifications-screen";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("notifications.title") };

export default async function NotificationsPage() {
  preloadNotifications();
  await requireRole("employee");
  return <NotificationsScreen role="employee" />;
}
