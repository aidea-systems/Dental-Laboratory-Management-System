import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { unreadNotificationCount } from "@/features/notifications/queries";

// The number on the notification bell. Signed-in, active users only; the count itself is
// limited to the caller's own notifications by Row Level Security.
export async function GET() {
  try {
    const user = await getSessionUser();
    if (!user || user.status !== "active") {
      return NextResponse.json({ count: 0 }, { status: 401 });
    }
    return NextResponse.json(
      { count: await unreadNotificationCount() },
      { headers: { "cache-control": "no-store" } },
    );
  } catch {
    return NextResponse.json({ count: 0 }, { status: 503 });
  }
}
