// The owner's second step (Phase 10) is SWITCHED ON. It was off for the MVP from
// 2026-12-29 ("remove 2FA, its not needed for MVP. Keep the code just remove functionality
// for now") and came back on 2026-12-31, before real users ("bring back 2FA").
//
// This value and private.second_step_required() in the database must agree:
// lib/auth/second-step-switch.test.ts fails when they do not. To change it, change this
// AND add a migration in which that function returns the same.
//
// No imports: scripts/lib/accounts.mjs and the browser tests read this file as well.
export const OWNER_SECOND_STEP = true;
