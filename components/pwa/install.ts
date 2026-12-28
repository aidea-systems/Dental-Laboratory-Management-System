// Whether this browser offers to install the application, and where it runs. Kept outside
// React: the browser announces "this can be installed" once, right after the page loads,
// long before the profile page that shows the button is opened.

/** Chrome's event; not in TypeScript's own list of events. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export type InstallState = "unknown" | "installed" | "can-install" | "ios" | "android" | "other";

let offered: InstallPromptEvent | null = null;
let installed = false;
let watching = false;
const listeners = new Set<() => void>();

function changed() {
  for (const listener of listeners) listener();
}

/** Starts listening for the browser's offer. Called once, from the root layout. */
export function watchInstallOffer() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  window.addEventListener("beforeinstallprompt", (event) => {
    // The browser's own banner is not shown; the button on the profile page is.
    event.preventDefault();
    offered = event as InstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    offered = null;
    installed = true;
    changed();
  });
}

export function subscribeInstall(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function installState(): InstallState {
  const standalone =
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (installed || standalone) return "installed";
  if (offered) return "can-install";
  const agent = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(agent)) return "ios";
  if (/Android/.test(agent)) return "android";
  return "other";
}

/** Shows the browser's question. True when the person agreed. */
export async function askToInstall(): Promise<boolean> {
  const event = offered;
  if (!event) return false;
  await event.prompt();
  const choice = await event.userChoice;
  // The browser gives each offer once.
  offered = null;
  changed();
  return choice.outcome === "accepted";
}
