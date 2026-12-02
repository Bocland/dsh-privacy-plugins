# Conversation purge

Deletes one conversation completely instead of only hiding it.

## What it adds

A **Delete conversation and wipe its data** entry in the conversation menu of the
sidebar row, followed by a confirmation dialog that first measures the target.

## What is removed

| Location | Content |
|---|---|
| `<DSH_HOME>/sessions/<workspace>/<session>/` | the session log (`session.v4.jsonl.zstd`) |
| `<DSH_HOME>/storages/session_projcache/sessions/<session>.json` | projection checkpoint |
| `<DSH_HOME>/attachments/v1/objects/<xx>/<hash>` | image and file objects no other log names |
| `<DSH_HOME>/cache/attachments/request-images/<xx>/<hash>` | cached request renders of the same objects |
| the OS temp root | `dsh-spill-*/session-*` directories holding that conversation's tool output |
| workspace registry | the session is archived, so the sidebar drops the row |

Files are overwritten with random bytes before the directory entry disappears,
unless the confirmation dialog's overwrite option is switched off.

## Limits

- **Running conversations are refused.** Archive the session only after its turn,
  subagents, jobs, and schedules are idle; the dialog reports the refusal.
- **Shared attachments are kept.** Attachments are content-addressed and stored
  once, so an object still named by another conversation survives.
- **The registry keeps a stale archive id.** Removal from the durable workspace
  record happens through the supported archive call; the sidebar entry disappears
  immediately, and the ID left in the archive set is inert.
- **Irreversible.** There is no trash, no undo, and no backup written by the plugin.

## Host channel

The dialog posts to the exact Fetch route `/api/session-purge` (`inspect`,
`purge`). The route is registered through the Connection Fetch registry, so only
the owner Peer of this local Harness reaches it; remote viewers get 403.
