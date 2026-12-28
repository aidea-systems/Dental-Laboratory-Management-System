import { NextResponse } from "next/server";
import { APP_VERSION } from "@/components/pwa/version";

// Which build this server runs. An open application compares it with the build it was
// loaded from and offers to refresh when they differ (`AppUpdates`). It says nothing else,
// and like every address outside the public ones it answers signed-in visitors only.
export function GET() {
  return NextResponse.json({ version: APP_VERSION }, { headers: { "cache-control": "no-store" } });
}
