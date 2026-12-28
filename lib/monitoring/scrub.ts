// What an error report may hold (BUILD_PHASES Phase 10: "error monitoring without patient
// data"). A report says where the code failed and how, never what the data was. These
// functions take out everything that could be data: quoted values, e-mail addresses, ids
// and numbers. No imports, so the same code runs on the server and in the browser.

const EMAIL = /[^\s"'<>()]+@[^\s"'<>()]+\.[a-z]{2,}/gi;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

/** A message with its values taken out and its length limited. */
export function scrubText(text: unknown, limit = 300): string {
  if (typeof text !== "string") return "";
  return (
    text
      .replace(EMAIL, "[email]")
      .replace(UUID, "[id]")
      // Whatever is quoted is a value: "…", „…“, `…`, and '…' where it starts a word.
      .replace(/"[^"]*"/g, '"[…]"')
      .replace(/„[^“”"]*[“”"]/g, "„[…]“")
      .replace(/`[^`]*`/g, "`[…]`")
      .replace(/(^|[\s(=:,])'[^']*'/g, "$1'[…]'")
      // PostgreSQL: Key (name)=(the value).
      .replace(/\)=\([^)]*\)/g, ")=([…])")
      .replace(/\d{3,}/g, "[n]")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, limit)
  );
}

/** The frames of a stack: where in the code, without the message and without queries. */
export function scrubStack(stack: unknown, frames = 10): string[] {
  if (typeof stack !== "string") return [];
  return stack
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.startsWith("at ") || /^[^\s@]*@\S+:\d+:\d+$/.test(line))
    .slice(0, frames)
    .map((line) =>
      line
        .replace(/\?[^\s:)]*/g, "")
        .replace(EMAIL, "[email]")
        .replace(UUID, "[id]")
        .slice(0, 200),
    );
}

/** An address without its query, with every id replaced: which page, not which record. */
export function scrubPath(path: unknown): string {
  if (typeof path !== "string") return "";
  const [plain = ""] = path.split(/[?#]/);
  return plain
    .split("/")
    .map((part) => {
      if (UUID.test(part)) {
        UUID.lastIndex = 0;
        return "[id]";
      }
      UUID.lastIndex = 0;
      if (/^\d+$/.test(part)) return "[n]";
      return part.length > 40 ? "[…]" : part;
    })
    .join("/")
    .slice(0, 200);
}

export interface ErrorReport {
  source: "server" | "browser";
  /** The class of the error, for example `TypeError`. */
  name: string;
  message: string;
  stack: string[];
  /** Next.js gives a server error a short code; the same code is on the user's screen. */
  digest?: string;
  /** The page as a pattern (`/vlasnik/poslovi/[id]`), never an address with an id. */
  route: string;
  /** What ran: a page, a route handler, a Server Action, the proxy. */
  kind?: string;
  method?: string;
  /** The role of whoever saw the error, when known. Never who. */
  role?: string;
  /** The build (a commit). */
  release: string;
  at: string;
}

interface ErrorLike {
  name?: unknown;
  message?: unknown;
  stack?: unknown;
  digest?: unknown;
}

/** The parts of a thrown value that a report may hold. */
export function describeError(
  error: unknown,
): Pick<ErrorReport, "name" | "message" | "stack" | "digest"> {
  const value: ErrorLike =
    typeof error === "object" && error !== null ? (error as ErrorLike) : { message: String(error) };
  const digest = typeof value.digest === "string" ? value.digest.slice(0, 60) : undefined;
  return {
    name: typeof value.name === "string" ? value.name.slice(0, 60) : "Error",
    message: scrubText(value.message),
    stack: scrubStack(value.stack),
    ...(digest ? { digest } : {}),
  };
}
