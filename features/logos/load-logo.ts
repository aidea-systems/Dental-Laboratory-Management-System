import { getLogoUrlAction } from "./actions";

/**
 * The bytes of the caller's logo, for the browser that draws a document: the laboratory's
 * for the owner, the own clinic's for a dentist. Null when there is none, and also when it
 * could not be fetched: a document is drawn without its logo sooner than not at all.
 */
export async function loadLogo(): Promise<Uint8Array | null> {
  try {
    const link = await getLogoUrlAction();
    const url = link.data?.url;
    if (link.status !== "success" || !url) return null;
    const response = await fetch(url);
    if (!response.ok) return null;
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return null;
  }
}
