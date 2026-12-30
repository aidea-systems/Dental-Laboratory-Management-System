/** Where the button "Demo" leads: a page of this site, or another site in a new tab. */
export interface DemoAddress {
  href: string;
  external: boolean;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Reads the setting DEMO_URL. A path of this site ("/demo") or a whole https address (the
 * demo site, when the laboratory's own site holds real data). Anything else is no address:
 * the button is then not shown, rather than leading somewhere unexpected.
 */
export function parseDemoAddress(value: string | null | undefined): DemoAddress | null {
  const text = value?.trim();
  if (!text) return null;

  if (text.startsWith("/")) {
    if (text.startsWith("//") || text.includes("\\")) return null;
    try {
      const url = new URL(text, "http://internal.invalid");
      if (url.origin !== "http://internal.invalid") return null;
      return { href: `${url.pathname}${url.search}`, external: false };
    } catch {
      return null;
    }
  }

  try {
    const url = new URL(text);
    const secure = url.protocol === "https:";
    const local = url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
    if (!secure && !local) return null;
    if (url.username || url.password) return null;
    return { href: url.toString(), external: true };
  } catch {
    return null;
  }
}
