import type { Metadata } from "next";
import { ProfileScreen } from "@/features/profile/profile-screen";
import { requireRole } from "@/lib/auth/session";
import { t } from "@/lib/i18n";

export const metadata: Metadata = { title: t("profile.title") };

export default async function ProfilePage() {
  const user = await requireRole("accountant");
  return <ProfileScreen user={user} />;
}
