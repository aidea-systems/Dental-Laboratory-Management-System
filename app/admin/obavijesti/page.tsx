import type { Metadata } from "next";
import {
  NotificationsScreen,
  preloadNotifications,
} from "@/features/notifications/components/notifications-screen";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("notifications.title") };

// The system administrator is told when an invitation of its is accepted, and nothing
// else: every other notification is about a laboratory's work.
export default async function AdminNotificationsPage() {
  preloadNotifications();
  await requireRole("admin");
  return <NotificationsScreen role="admin" />;
}
