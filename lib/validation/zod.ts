import { z } from "zod";

// The one place `zod` is imported from. Everything else imports `z` from here (ESLint
// refuses a direct import).
//
// Zod can build a faster parser with `new Function`, and tries once whether it may. The
// application's Content Security Policy (BUILD_PHASES Phase 10) forbids `eval` in every
// form, so the try itself is reported as a violation on each page. `jitless` tells zod
// not to try. It is set before any schema is made, because a schema file reaches zod
// only through this one. The same setting on the server, so that a form is checked by
// exactly the same code in both places.
z.config({ jitless: true });

export { z };
