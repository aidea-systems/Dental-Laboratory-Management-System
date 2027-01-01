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

// Who signs in in two steps where the switch is on: the owner, the system administrator
// (2026-12-31) and the people of a clinic, a partner laboratory's contact person among
// them (the owner, 2027-01-01: "clinic people should also have authenticator"). The
// employee and the accountant sign in with the password alone.
//
// private.active_role() in the database names the same roles, and the same test compares
// the two. To change the list, change it here AND add a migration.
export const SECOND_STEP_ROLES = ["owner", "admin", "dentist"];
