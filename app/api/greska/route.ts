import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth/session";
import { sendReport } from "@/lib/monitoring/report";
import { scrubPath, scrubStack, scrubText } from "@/lib/monitoring/scrub";

// Takes the report of an error that happened in somebody's browser and passes it on to
// error monitoring (BUILD_PHASES Phase 10). Signed-in, active users only, from this
// application's own pages only. Whatever arrives is scrubbed again here: the report says
// which page and what failed, the role of who saw it, and never a value of the data.

const LONGEST_BODY = 8000;

const text = (value: unknown) => (typeof value === "string" ? value : "");

export async function POST(request: Request) {
  try {
    const site = request.headers.get("sec-fetch-site");
    if (site && site !== "same-origin") return new NextResponse(null, { status: 403 });
    const user = await getSessionUser();
    if (!user || user.status !== "active") return new NextResponse(null, { status: 401 });

    const raw = await request.text();
    if (raw.length > LONGEST_BODY) return new NextResponse(null, { status: 413 });
    const body: unknown = JSON.parse(raw);
    if (typeof body !== "object" || body === null) return new NextResponse(null, { status: 400 });
    const sent = body as Record<string, unknown>;

    await sendReport({
      source: "browser",
      name:
        text(sent.name)
          .replace(/[^A-Za-z]/g, "")
          .slice(0, 60) || "Error",
      message: scrubText(sent.message),
      stack: scrubStack(
        Array.isArray(sent.stack)
          ? sent.stack.filter((line) => typeof line === "string").join("\n")
          : "",
      ),
      route: scrubPath(sent.route),
      role: user.role,
      release: text(sent.release)
        .replace(/[^0-9a-f]/gi, "")
        .slice(0, 40),
      at: new Date().toISOString(),
    });
    return new NextResponse(null, { status: 204 });
  } catch {
    return new NextResponse(null, { status: 400 });
  }
}
