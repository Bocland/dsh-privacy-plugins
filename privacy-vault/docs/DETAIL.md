# Privacy vault

Turns any workspace into a locked one: its conversations are covered by a lock
screen until the password is entered.

## Use

1. Right-click a workspace in the sidebar and choose **Set a privacy password…**.
2. The workspace stays unlocked for the configured window (`unlockMinutes`, 15 by
   default). Right-click it again for **Lock now**, **Unlock…**, or
   **Remove privacy protection…**.
3. Open any conversation of that workspace while it is locked: the whole window is
   replaced by the lock screen until the password is accepted.

## Where the password lives

The Host half stores a PBKDF2-SHA256 verifier (210 000 iterations, 16-byte random
salt) in `<DSH_HOME>/plugin-data/privacy-vault.json`. The plaintext password is
never written or sent anywhere; the Client sends it once per unlock and keeps no
copy. Unlock windows live in Host memory, so closing the Harness process locks
every protected workspace again.

## Forgot the password

The verifier file is the only source of truth, so forgetting ends in a reset, not
in a lost conversation:

1. Run `重置隐私密码.cmd` in this folder (or `powershell -File reset-vault.ps1`).
   `-WorkspaceId <id>` clears one lock, the default clears all; `-DryRun` only
   lists them.
2. The script backs the old file up next to it and writes an empty lock table.
3. Wait for the 30-second state poll, or press Ctrl+R in the DSH window: the lock
   screen disappears and every conversation is readable again.

Conversation content is untouched by a reset. Because that file is the whole
secret store, anyone who can read it can also clear your locks; add OS-level file
permissions or BitLocker when the lock must survive a person with disk access.

## Limits

- **This is an in-app lock, not disk encryption.** The session logs under
  `<DSH_HOME>/sessions` stay readable to anything that can read those files. Use
  OS-level disk encryption to protect data at rest.
- **Only the visible conversation is covered.** The lock screen replaces the whole
  window, but conversation titles remain in the sidebar list and the Harness Host
  still holds the session in memory after the conversation was opened.
- **The password cannot be recovered.** Removing the protection requires the
  current password; deleting `plugin-data/privacy-vault.json` removes every lock
  (that file is the only verifier store).
- **Any client of this Harness is the owner.** The vault gates the UI, so a second
  browser tab you unlock shares the same Host-side unlock window until it expires.
