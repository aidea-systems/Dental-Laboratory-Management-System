# Backup and restore

For whoever maintains the system. BUILD_PHASES Phase 10, SRS 23.1.

## What is backed up, and where it goes

One backup holds **the whole laboratory**: every table of the application, the logins
(with the owner's devices for the second step) and every stored file (scans, photographs,
attachments, purchase documents, invoices, the laboratory's own files).

Supabase's own daily backups cover the database only, never the files, and live in the
same account. This backup is separate from them on purpose: it is made by a script,
encrypted before it leaves the machine that makes it, and copied to **another provider**.

| Piece                                       | What it is                                                        |
| ------------------------------------------- | ----------------------------------------------------------------- |
| `npm run backup`                            | Makes one backup and reports it to the application                |
| `npm run backup:restore -- --from <folder>` | Puts a backup into an empty project and checks the result         |
| `npm run backup:rehearse`                   | The whole circle on this computer, with invented data (no Docker) |
| `.github/workflows/backup.yml`              | Runs the backup every night at 01:30 UTC, once switched on        |
| Owner → Postavke → Sigurnosne kopije        | The log, and the state the alarm reads                            |

A backup is a folder `backup-<time>`: `backup.json` (not secret), `manifest.enc`,
`db/*.enc`, `files/*.enc`. Everything but `backup.json` is encrypted with AES-256-GCM
under a key made from the passphrase. **Without the passphrase a backup cannot be opened
by anybody.** Keep it in two places that are not the place of the backups: the scheduler's
secrets, and on paper with the owner.

## The alarm

The script tells the application how each run ended (`record_backup_run`, with the secret
key). The owner sees:

- **nije uspjela**: the last run reported a failure. Also a notification;
- **kasni**: the last good backup is older than 26 hours (the schedule stopped, the
  secrets expired, the runner was down: anything that keeps a report from arriving);
- **još nije postavljena**: no run has ever reported.

The alarm is on the owner's first screen until a good backup arrives. A failed scheduled
run also sends GitHub's own e-mail to whoever watches the repository.

## Setting it up (once, for the production project)

1. Choose the other provider (any that `rclone` supports: Backblaze B2, Cloudflare R2, a
   second cloud account). Create a bucket that is private, and an access key that can
   write to that bucket only.
2. Make an rclone configuration with a remote named `offsite` for it (`rclone config`
   on your own computer; the result is in `rclone config file`).
3. Choose the passphrase: at least 20 characters, made by a password manager. Write it on
   paper for the owner.
4. In the GitHub repository: the secrets and variables listed at the top of
   `.github/workflows/backup.yml`. The database address is the **Session pooler** one
   from the Supabase dashboard (Connect → Session pooler), with the database password.
5. Set the variable `BACKUP_ENABLED` to `true`, then run the workflow by hand once
   (Actions → Daily backup → Run workflow).
6. In the application, as the owner: Postavke → Sigurnosne kopije must show the run as
   "Uspjela", and the bucket at the other provider must hold a folder `backup-<time>`.
7. Do the restore drill below, and write its date into the table at the end of this file.

To run a backup by hand instead (for example before a risky change): put the same values
in the environment and run `npm run backup`. `BACKUP_DIR` is where the folder is written;
`BACKUP_AFTER` is the command that copies it away, with `{dir}` and `{name}` filled in.

## Restoring, step by step

A restore always goes into an **empty** project. It never overwrites a laboratory: the
script refuses a target that has a login. If the live project is damaged, restore into a
new one and point the application at it.

1. **Get the backup.** `rclone copy offsite:<path>/backup-<time> ./restore/backup-<time>`.
   Take the newest one whose run the application's log shows as "Uspjela".
2. **Make the target.** A new Supabase project (same region, same plan). In its
   dashboard: Authentication settings as in OWNER_TODO (e-mail confirmation, the Site URL,
   the multi-factor setting on).
3. **Give it the tables.** Check out the commit the backup was made with (the newest
   migration applied to the source at that time), link the CLI to the NEW project
   (`npx supabase link --project-ref <new>`; read the "Target:" line), and apply the
   migrations (`npx supabase db push`). Do not create an owner and do not sign up.
4. **Restore.** With the new project's values:

   ```
   RESTORE_SUPABASE_URL=https://<new>.supabase.co
   RESTORE_SECRET_KEY=<the new project's secret key>
   RESTORE_DATABASE_URL=<the new project's Session pooler address>
   BACKUP_PASSPHRASE=<the passphrase>
   npm run backup:restore -- --from ./restore/backup-<time>
   ```

   The script asks you to type the target's address. It then writes every table in one
   transaction with triggers off, uploads every file, and compares: the number of rows
   and a checksum for every table, the SHA-256 of every file read back from Storage.

5. **Read the report.** "Restored and checked: N tables (R rows) and F files are
   identical to the backup" is the only good ending. Anything else lists what differs and
   ends with an error code: do not go on.
6. **Point the application at the new project.** In Vercel: `NEXT_PUBLIC_SUPABASE_URL`,
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`; redeploy.
7. **Check as people.** The owner signs in with the password and the code of the same
   authenticator app as before (the devices come back with the database). Open a job, open
   a photograph, download a scan. An employee signs in and sees the jobs in production.
8. **Tell everybody** that work done after the time of the backup is not there, and what
   that time was (`manifest` start time: the script prints it first).
9. **Switch the backup to the new project** (the three `BACKUP_*` secrets), and run it.

What a restore does not bring back: sessions (everybody signs in again), and links that
were already sent by e-mail.

## What has been rehearsed, and what has not

`npm run backup:rehearse` runs steps 1 to 5 and 7 on this computer: it makes the demo
laboratory, backs it up, refuses a wrong passphrase, restores into a second empty stack,
compares every table and file, signs in as an employee and as the owner, downloads a file
through the application's own link, then breaks a backup on purpose and sees the alarm go
on and off. Run it after any change to a migration or to the scripts in `scripts/backup`.

| Date       | Where                                               | Result                 | By          |
| ---------- | --------------------------------------------------- | ---------------------- | ----------- |
| 2026-12-29 | Local stack (demo: 46 tables, 1,619 rows, 6 files)  | 18 of 18 checks passed | development |
| 2026-12-29 | Local stack (demo: 48 tables, 1,651 rows, 9 files)  | 18 of 18 checks passed | development |
| 2026-12-29 | Local stack (demo: 49 tables, 1,671 rows, 9 files)  | 18 of 18 checks passed | development |
| 2027-01-02 | Local stack (demo: 62 tables, 2,484 rows, 13 files) | 18 of 18 checks passed | development |
|            | Supabase: production → an empty second project      | **not done yet**       |             |

The drill on real Supabase projects is **open**: it needs the production project and a
second empty project, which only the owner's accounts can make. Until that row is filled
in, these points are untested on Supabase itself:

- the restore turns triggers off with `session_replication_role = replica`; the project's
  `postgres` role must be allowed to (Supabase documents it for restores);
- writing `auth.users`, `auth.identities` and `auth.mfa_factors` from a script;
- Storage uploads of the largest files (up to the plan's limit) with the secret key;
- the workflow itself (rclone, the pooler address, the schedule).

Tables are read into memory one at a time: fine for a laboratory, not for a table of
several gigabytes.
