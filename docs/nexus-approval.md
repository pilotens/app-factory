# Approving NEXUS tasks from the app

Status: the app side is built and tested with synthetic data. The private side below does not exist, so no real approval can be made from the app.

## Why this design

App Factory is a public static site. It cannot hold a Notion key or prove who the owner is, and its content security policy only allows `api.github.com`. GitHub can do both: it authenticates the caller, and a workflow in the private `nexus-ops` repository can hold the Notion key as an Actions secret. That needs no new host, origin or vendor. Workflow runs count against the included Actions minutes.

```
app ──dispatch(decision_id, task_id, revision)──▶ nexus-ops workflow ──▶ Notion
app ◀──────── dashboard/decisions/<decision_id>.json ◀── read back ◀──────┘
```

## What is missing

1. **Workflow** `.github/workflows/nexus-approve.yml` on `main` in `nexus-ops`, following the contract below.
2. **Notion integration** with read and update access to the work queue only, stored as an Actions secret in `nexus-ops`. Notion cannot limit an integration to one property, so it could technically edit every field in that database.
3. **Owner token**: fine-grained, `nexus-ops` only, Actions: write (Metadata: read is automatic), short expiry. GitHub cannot limit it to one workflow. Save it in iPhone Passwords for `pilotens.github.io` with the user name `nexus-godkannande`. The ordinary read token also needs Actions: read on `nexus-ops`, so that the app can see that the workflow exists.
4. **Overview**: the job that writes `dashboard/overview.json` must add `approval` to each task.
5. **Worker**: everything that picks up tasks must check the approved version before it starts (see below). Until it does, "a changed task needs a new approval" is only a label in the app.

Items 1–3 and 5 change permissions or scheduled tasks and need the owner's decision.

## Overview: `tasks[].approval`

| Field | Meaning |
|---|---|
| `approved` | Godkänd in Notion, true or false |
| `revision` | SHA-256 (hex) of the content that is approved |
| `approved_revision` | The `revision` of the latest logged decision. Omit it if the box was ticked directly in Notion |
| `scope`, `result` | What is included, and the expected result. Required, at most 4,000 and 2,000 characters |
| `consequences` | Cost, risk or effects. Optional |
| `depends` | `[{id, title, met}]` |

`revision` covers title, owner, project, priority and the task text above the first run log. Leave out status, Godkänd and the last-edited time: the approval itself changes those.

## Workflow contract

Inputs: `decision_id` (UUID), `task_id`, `revision`. Pass them through `env`, never directly into a shell command, and check their format. Run one at a time with a `concurrency` group. Check in this order and stop at the first failure:

1. `github.actor` and `github.triggering_actor` are the repository owner, otherwise `denied`.
2. Exactly one row has this Överlämnings-ID, otherwise `not_allowed`.
3. The revision computed from Notion now equals the input, otherwise `changed`. Update the task in the overview so that the app can show the new text.
4. The same task and version is already approved: `already`, with the original time. No second log entry.
5. Status is Redo or Backlog, otherwise `not_allowed`.
6. Set Godkänd. Change Backlog to Redo only if every dependency is met. Touch nothing else and start no agent.
7. Read the row back. If it does not match: `write_failed`.

Then write the log entry, update the task in the overview, and last write `dashboard/decisions/<decision_id>.json`:

```json
{"schema":"nexus.decision.v1","decision_id":"…","task_id":"…","revision":"…","outcome":"approved","notion_confirmed":true,"status":"Redo","by":"…","decided_at":"2026-12-17T10:00:00Z","run_id":1}
```

`outcome` is `approved`, `already`, `changed`, `denied`, `not_allowed` or `write_failed`. No secrets and no task text in the log. The app waits up to two minutes and then shows that the answer is missing.

## Worker check

Before it sets Pågår, the worker computes `revision` from Notion and looks for an `approved` decision for the same task and version. Anyone who can write to `nexus-ops` can write a decision file, so it also checks through the API that `run_id` is a successful run of this workflow, started by the owner. If anything is missing, the task is not started.

## Before switching on

Repeat the acceptance test with one synthetic row in the real queue: approve, Not now, double tap, changed task, missing dependency, a token from another account, and a Notion write error. Do it on a physical iPhone.
