# The owner's second step: recovery

For whoever maintains the system. BUILD_PHASES Phase 10 ("two-factor login for the owner,
enforced on the server, with a recovery procedure").

## How it works

The owner signs in with the password and then with a six-digit code from an authenticator
app. Supabase Auth keeps the devices and checks the codes. A session that has only the
password has no role in the database (`private.active_role()`): it reads its own account
row and nothing else, and the application sends it to `/dva-koraka`. A password-reset
link is one step as well: the owner types a code before a new password can be set.

**The system administrator signs in the same way** (2026-12-31), and everything in this
document holds for that account too: `npm run owner:reset-second-step` takes an e-mail
address, and removes the devices of an administrator as it does an owner's. An
administrator who has lost every device is the one case where nobody inside the
application can help: only whoever holds the server's secret key can run the command.
So an administrator keeps two devices from the first day.

**The people of a clinic sign in the same way** (2027-01-01: every doctor, and the
contact person of a partner laboratory). A doctor sets the first device up at the first
sign-in, right after accepting the invitation, and adds a second one under
Profil → Uređaji za prijavu. A doctor who has lost every device writes or calls the
system administrator, who makes sure who is asking (step 1 below) and runs the same
command with the doctor's e-mail address. A laboratory's owner cannot do it for a
doctor: an account of a clinic reads the clinic's jobs at every laboratory.

An account that existed before that day had no device: it is asked to set one up at its
next sign-in, and whoever signs in first with its password holds the device. For an
account that several people used with one password, decide who keeps it before then.

The employee and the accountant are not asked for a second step.

## So that recovery is never needed

On the first sign-in the owner sets up one device. Straight after that, under
Profil → Uređaji za prijavu, the owner should add a **second device** (another phone, a
tablet, or an authenticator app on the office computer). Either one then signs in, and a
lost one is removed from the same page. The page warns while there is only one.

## When every device is lost

Nobody can get in through the application, by design. The way back needs the secret key:

1. **Make sure it is the owner who asks**: in person, or by calling the number you
   already have. An e-mail or a message is not enough: a stolen mailbox is exactly the
   case the second step protects against.
2. On a computer that has the project's `.env.local` (the production address and secret
   key): `npm run owner:reset-second-step`. It asks for the owner's e-mail address twice,
   then removes the owner's devices. The owner's open sessions end. The password is not
   changed and nothing of the laboratory is touched.
3. The owner signs in with the password and is asked at once to set up a new device.
   Stay on the phone until that is done: between step 2 and this one the password alone
   is enough to set up a device.
4. If there is any doubt about the password too, the owner changes it right after
   (Profil → Lozinka).
5. Write it down: the date, who asked, how you made sure, who ran the command.

The same command works on the local stack and is used by the browser tests before every
run (`tests/e2e/auth.setup.ts`), so it is exercised every time the tests are.

## For a demonstration

`npm run demo` and `npm run lite` print an address, `/__lite/code`, that shows the code
the demo owner's app would show; with `?email=` and an address it shows the code of that
account, a doctor's too (every doctor of the demo gets a device when the demo is made).
It exists on the local stand-in only. `npm run demo:reset` (a hosted demo project)
prints the owner's key and the key of each doctor, to add to an authenticator app.
