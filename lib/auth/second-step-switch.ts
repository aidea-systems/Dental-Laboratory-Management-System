// The owner's second step (Phase 10) is SWITCHED OFF for the MVP. The owner's decision of
// 2026-12-29: "remove 2FA, its not needed for MVP. Keep the code just remove functionality
// for now".
//
// Everything of the second step stays in the code. To turn it on again, set this to true
// AND add a migration in which private.second_step_required() returns true: the two must
// agree, and lib/auth/second-step-switch.test.ts fails when they do not.
//
// No imports: scripts/lib/accounts.mjs and the browser tests read this file as well.
export const OWNER_SECOND_STEP = false;
