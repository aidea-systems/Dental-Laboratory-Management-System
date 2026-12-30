// The visitor of the demo (the owner, 2026-12-30): a partner laboratory has a button
// "Demo" that shows the application as a laboratory's owner sees it, with invented data and
// nothing that can be changed.
//
// The account is made by the demo seed (scripts/lib/accounts.mjs, `createDemoViewer`) and
// is an owner whose every request the database makes read-only
// (20270118100000_demo_viewer.sql). A test compares this address with the seed's.

export const DEMO_VIEWER_EMAIL = "gost@lab.test";
