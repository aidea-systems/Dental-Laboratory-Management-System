/**
 * The build this code belongs to: the commit it was built from (`next.config.ts`). It is
 * written into the browser's code and into the server's at build time, so the two can be
 * compared. Empty when the build could not tell (then no update is ever announced).
 */
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "";
