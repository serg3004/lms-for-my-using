# Checklists: settings and sessions

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Workplace-training settings, session lifecycle, criteria and scoring, reminders, session admin API, employee-list import, summary export.

## Checklist workplace-training settings

`GET/PATCH /checklists/workplace-settings` is tenant-scoped configuration for the planned Checklist
"workplace training session" mode (`docs/archive/completed-plans/CHECKLIST_WORKPLACE_TRAINING_IMPLEMENTATION_PLAN.md`,
`docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md`). `organizationId` always comes from the
authenticated caller, never a request parameter or body field. A tenant that has never written a
settings row reads back documented safe defaults instead of a 404: `moduleEnabled=true` (switching it off closes
scheduling and conducting, see `CHECKLIST_SESSION_WORKFLOW.md`; only an administrator may change it),
`highPerformanceThreshold=90`, `criticalThreshold`/`lowThreshold` both `null`
(`docs/status/OPEN_DECISIONS.md` DEC-CHKS-001 -- an unresolved owner decision, not an omission),
`defaultGeolocationPolicy=off`, `feedbackVisibility=after_completion`. `PATCH` is a partial update:
only the fields present in the request body change, and `criticalThreshold`/`lowThreshold` accept an
explicit `null` to clear a previously-set value. A request setting both `criticalThreshold` and
`lowThreshold` is rejected (422) if `criticalThreshold < lowThreshold`. `defaultGeolocationPolicy` is
a tenant-wide default that `POST /checklist-sessions` can override per session
(`locationCapturePolicy` in the request body); `highPerformanceThreshold`/`criticalThreshold`/`lowThreshold`
are not yet consumed by any scoring endpoint (deferred to a future reporting PR).

## Checklist sessions (workplace-training lifecycle)

`ChecklistSession` (PR 288/289) is a 1:1 overlay over an existing `ChecklistInstance`
(`docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md`), not a new top-level entity -- it never
duplicates score or snapshot fields already owned by the instance. Observer is the existing
`instructor` role in the original overlay design; PR 351 makes selection configurable as described below.

Endpoints: `POST /checklist-sessions` (create), `GET /checklist-sessions` (list, paginated, filters
by `status`/`observerId`/`overdueOnly`; `sort=recent` orders newest-started first and `excludeSessionId` leaves one
session out -- the observer's "past sessions" block (PR 332) uses `status=completed&learnerId&checklistId&sort=recent`
inside the usual `sessionScope()`), `GET /checklist-sessions/:id`, `GET
/checklist-sessions/:id/events` (append-only lifecycle audit trail), `PATCH /checklist-sessions/:id`
(reschedule), and one POST-action route per transition: `:id/start`, `:id/pause`, `:id/resume`,
`:id/complete`, `:id/cancel`.

State machine: `scheduled -> in_progress -> paused -> in_progress -> completed`, plus
`scheduled -> cancelled`. `complete` is reachable only from `in_progress`, never directly from
`paused`. Every transition and `create`/`reschedule` appends a `ChecklistSessionEvent` row in the
same database transaction as the mutation -- never a best-effort side write.

`PATCH` (reschedule) and observer reassignment are only accepted while `status === 'scheduled'`;
once a session starts, its participants are fixed for the rest of its lifecycle. Creating a session
validates the observer against the current tenant eligibility setting and that the target instance does not already
have one (`instanceId` is unique -- a second `POST` for the same instance is a 409).

Every mutating call (`PATCH` and every transition route) requires the caller's current `version` in
the request body. A `version` that no longer matches the row is a 409 (someone else already
transitioned or rescheduled it -- reload and retry); a structurally invalid transition for the
session's *current* status (e.g. `complete` on a `scheduled` session) is a 400, a distinct failure
class from the stale-write 409. Terminal transitions run inside a Postgres `Serializable`
transaction with bounded retry on serialization failure
(`runSerializableWithRetry`, `apps/api/src/modules/departments/org-structure-event.ts`, reused
rather than duplicated), so two concurrent requests racing on the same session can never both win.

Read access uses `ChecklistReviewAccessService.sessionScope()`: admin sees its tenant; manager sees
its team plus own observer assignments; instructor/mentor see own observer assignments; learner
sees own employee sessions plus own observer assignments. Feedback masking still applies to the
employee view, while an assigned observer sees the information needed to conduct their session.
`checklistSessionsRead` includes all system roles. Scheduling/export use the independent
`sessionManagementScope()` (admin tenant, manager effective team); `checklistSessionsManage`
remains admin/manager. `checklistSessionsRunOwn` includes all five roles but always requires
`observerId == currentUser.id` for conduct, including admin.

`GET /checklist-sessions/to-conduct` returns the usual paginated projection, pinned to the
caller as observer; query filters are intersected with this scope. `GET
/checklist-sessions/:id/conduct` returns the usual detail projection with the same own-only
scope (foreign/non-observed/nonexistent IDs all return 404). Both return live observer feedback.
The existing instance detail, item answer/skip/photo routes admit the assigned observer; every
session-linked instance write independently verifies its observer in the service. Standalone
instance and reviewer rules remain unchanged. Observer UUIDs are normalized at the HTTP boundary;
service identity checks also ignore UUID letter case. A bulk request containing its observer as
an employee is rejected before any assignments are written. Employee = observer is rejected on single/bulk/repeat
creation and reassignment, without changing existing rows or lifecycle audit events.

The existing `/instructor/checklists/sessions` list/detail routes admit authenticated observers
of every system role and use their role's existing shell. Learners reach the shared queue from
«Чек-листы», managers from «Моя команда», mentors from their existing checklist page; no menu
items or other instructor routes are granted. The block disappears when there are no assignments.

Conduct actions (start/pause/resume/complete, feedback, context and location submission) additionally
use `observerActionScope()`: all roles, including admin, must be the assigned observer (PR 352).
The manager+instructor read union never authorizes conducting another observer's session (404).
Cancellation retains the scheduler's team scope. A transition's idempotent replay checks current
object access before returning its cached response, even when the original version is stale; a key
already used for a different session transition returns 409. A denied replay performs no mutation.

`overdue` is a derived, not stored, boolean: true only while `status === 'scheduled'` and
`scheduledAt` has passed. It is not persisted and carries no separate lifecycle status of its own.

## Checklist criteria, skip, scoring v1, and geolocation capture (PR 290)

Extends the existing `ChecklistItem`/`ChecklistItemResult`/`ChecklistInstance` pipeline
(`docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md` scoring v1) -- no new result table, no
second scoring algorithm. Applies to every checklist (session-backed or plain), but is a no-op for
any checklist that never uses the new per-item fields: `weight` defaults to `1` and `allowSkip`/
`autoSkipUnanswered` default to `false`, so a checklist created before PR 290 scores exactly as it
did before.

`ChecklistItem` gains three optional creation/update fields: `weight` (1-100, default 1, multiplies
into both a criterion's earned and max score), `allowSkip` (default false, whether this criterion
may be explicitly skipped), and `autoSkipUnanswered` (default false, whether an unanswered instance
of this criterion silently resolves as skipped instead of blocking completion). Setting
`autoSkipUnanswered=true` requires `allowSkip=true` in the same effective state -- rejected as 422 on
create, and re-validated server-side on `PATCH` against the item's current stored state (a partial
update setting only one of the two fields is checked against what the other already is in the DB).

`POST /checklist-instances/:instanceId/items/:itemId/skip` (same `checklistItemResultsWrite` role
policy and instance-ownership/reviewer-access checks as the existing submit-result endpoint) records
`ChecklistItemResult.answerState = 'skipped'` for a criterion whose item has `allowSkip=true` (400
otherwise); clears any previously checked/scale-level answer and deletes a previously attached photo
object. Answering a skipped item afterward (`PATCH .../items/:itemId`) un-skips it (`answerState`
reverts to `'answered'`).

PR 425: `DELETE /checklist-instances/:instanceId/items/:itemId/answer` takes an answer back. Same roles, instance-ownership
and reviewer-access checks and the same writability rules as `PATCH .../items/:itemId` (the executor, the assigned observer
of a session, privileged roles; another tenant's instance or a foreign user is rejected like for an answer write; an expired
instance answers 400). A submitted or completed instance answers 409 `A finished checklist cannot be changed`; an unknown
criterion answers 404. The criterion goes back to `answerState = 'unanswered'` (`checked = false`, `scaleLevel = null`,
`points = 0`; a skip mark is removed too) and its review status returns to `pending`; the photo and the comment stay. The
instance total and the required-criteria progress are recomputed and the response is the updated instance (same shape as
`PATCH .../items/:itemId`). The audit trail gets one `item_answered` event, as for any other answer change.

Scoring formula: `earned = sum(item.weight * result.points)` and `max = sum(item.weight * itemMax)`,
both computed **only over items whose `answerState !== 'skipped'`** -- a skip is excluded from both
the numerator and the denominator, never counted as a zero. `ChecklistInstance.percentage` /
`totalScore` / `maxScore` are recomputed on every mutation exactly as before, now skip-aware.
`ChecklistInstance.scored` (new field) is `false` when the resulting max is zero (every item got
skipped, or a checklist has zero point-earning items) -- in that case `percentage` stays `0` but
callers must read `scored` to distinguish "nothing was actually gradable" from "failed everything";
`passed` is always `false` when `scored=false`, regardless of `percentage`. An `autoSkipUnanswered`
item that's still unanswered is auto-resolved to `answerState='skipped'` (a real, queryable
`ChecklistItemResult` row, not just a computed value) the moment any other mutation on the same
instance triggers a recompute -- it never blocks `allRequirementsSatisfied`, `isRequired` or not.

Photo evidence is unchanged from the existing pipeline: still
`ChecklistItemResult.photoUrl/photoObjectKey/photoFileName/photoMimeType/photoSizeBytes`, still the
same upload/presigned-download endpoints and access checks (`getItemPhotoDownload` scopes by
`instance.userId === requester || isPrivileged`, presigned URLs expire in 300s) -- no
`ChecklistEvidence` table, no more than one photo per criterion, and no malware-quarantine claim
this PR doesn't actually implement.

Geolocation capture: `POST /checklist-sessions/:id/location/:point` (`point` is `start` or `end`;
`checklistSessionsRunOwn` role policy plus `observerActionScope()`) and
`GET /checklist-sessions/:id/location` (read-oriented `sessionScope()`). At most one capture per `(session, point)`
-- enforced by the PR 288 unique constraint, so a duplicate submission is a 409, never a silent
overwrite ("start/end only, no continuous tracking" -- the client calls `getCurrentPosition` once
per point, never `watchPosition`; this endpoint pair is the server-observable half of that
constraint). A session whose `locationCapturePolicy` is `off` rejects any capture attempt (400);
`optional`/`required` both accept `captured`/`denied`/`unavailable` status reports (coordinates are
required in the request body if and only if `status === 'captured'`). A non-observer capture is rejected with 404 even for admin and even with
`overrideReason` (PR 352); previous override records are preserved. `GET .../location` applies a privacy-safe
projection: only the assigned observer and admin see `latitude`/`longitude`/`accuracyMeters`; every
other caller with read access to the session (e.g. a manager) sees only that a capture happened
(`capturePoint`/`status`/`capturedAt`/`capturedBy`), never where.

## Checklist session reminders (PR 291)

No new HTTP endpoints -- this is background automation over the `ChecklistSession` lifecycle, not a
request/response contract. `ChecklistSessionReminderWorker`
(`apps/api/src/modules/checklists/checklist-session-reminder.worker.ts`) is a recurring job
registered through the same `BackgroundJobsService.registerHandler`/`registerRecurring` pattern as
`ChecklistDeadlineWorker`, on its own job name (`checklists.session-reminders-due`) and scheduler id
-- the two coexist as independent recurring jobs; this one never touches `ChecklistInstance.dueAt`.

Two reminder types, tracked as `ChecklistSessionReminder` rows (unique per `(session, type)`, PR
288): `pre_start` (scheduled for 24h before `ChecklistSession.scheduledAt`, created when a schedule
is first set on `POST /checklist-sessions`, moved when rescheduled via `PATCH`, suppressed if the
schedule is cleared) and `incomplete_after_start` (scheduled for 24h after `startedAt`, created
exactly once by the `start` transition, never re-created by `resume`). Both are suppressed
(`status='suppressed'`, never sent) the moment a session reaches `completed` or `cancelled` -- the
lifecycle service does this synchronously in the same transaction as the transition, and the worker
independently re-checks session status before sending as a defensive second layer.

When a reminder becomes due, the worker claims it with a conditional `updateMany(... WHERE
status='pending')`: a count other than 1 means a concurrent run already claimed it, so retries
(whether from the job queue's own backoff or an overlapping worker tick) can never double-send --
this is a database-level idempotency guarantee, independent of and in addition to the queue's
`idempotencyKey` dedupe. Claiming, appending a `ChecklistSessionEvent` (`reminder_sent`), creating
an in-app `Notification` for the assigned observer, and writing an `OutboxEvent`
(`checklists.session-reminder-notify`) all happen in one transaction (`OutboxService.runInTransaction`)
-- this is the first production consumer of the `Notification`+`OutboxEvent` pairing in the
codebase. Email delivery is a separate, best-effort async step triggered by that outbox event:
`ChecklistSessionReminderDelivery` (mirroring `PasswordResetDelivery`,
`apps/api/src/modules/auth/password-reset.ts`) POSTs to a configured provider-neutral webhook
(`CHECKLIST_SESSION_REMINDER_DELIVERY_URL`/`_TOKEN`); an unconfigured endpoint is a documented,
valid no-op -- the in-app `Notification` is already durable regardless of whether email delivery is
configured or succeeds. PR 337: when `RESEND_API_KEY` and `MAIL_FROM` are set, both this delivery and
`PasswordResetDelivery` send the email directly through Resend (`common/mail/resend.ts`, recipient
looked up inside the organization) and the webhook is not used; a missing address is skipped, a
provider failure is counted in the delivery-error metric and never blocks the workflow. PR 342: when
Resend is not configured but `SMTP_HOST`, `SMTP_USER` and `SMTP_PASS` are, the same two deliveries
send through SMTP instead (`common/mail/smtp.ts`; `MAIL_FROM` defaults to `SMTP_USER`); Resend wins
if both are set, and a server rejection (auth, sender, recipient) counts as `http_error`.
Brevo (HTTPS API, for hosts that block outbound SMTP such as Railway Free/Trial/Hobby): when `BREVO_API_KEY`
and `MAIL_FROM` are set (and Resend is not), the same deliveries send through `common/mail/brevo.ts`;
priority is Resend, then Brevo, then SMTP, and a non-2xx Brevo response counts as `http_error`.

## Checklist session admin API (PR 292)

Rounds out the admin surface for `ChecklistSession` (list/detail/create already existed from PR
289) with bulk create, repeat, participant/checklist lookups for the "new session" wizard, and a
richer list/detail projection. PR 331 adds own-session creation rights for instructors (see
[`API_RBAC_MATRIX.md`](../API_RBAC_MATRIX.md), "Role policy vs object scope").

`POST /checklist-sessions/bulk` accepts one `checklistId` + up to 100 `learnerId`s + one shared
`observerId`/`scheduledAt`/`locationCapturePolicy`/`timezone`, and creates independent
instance+session pairs per learner. Own-only scope validation is request-wide before writes
(PR 331, below); otherwise this is **not** an all-or-nothing batch. Each recipient is processed
individually through the existing `ChecklistsService.assignChecklist` (so per-learner
active-assignment conflicts surface the same way a single `POST /checklist-instances` would) and
the response reports per-recipient outcome: `{learnerId, status: 'created'|'skipped'|'failed',
sessionId?, reason?}`, plus `created`/`skipped`/`failed` counts. A learner who already has an
active assignment for the checklist is `skipped` (400 from `assignChecklist`, not fatal to the
batch); an unknown/invalid learner is `failed` (404); anything else propagates as a real error and
aborts the remaining batch. One `checklist_session.bulk_created` audit-log entry is written per
call, summarizing total/created counts.

PR 329 adds optional `durationMinutes` (integer 1–1440, or `null`/omitted when unknown) to
single create, bulk create, versioned PATCH, and session responses. Existing rows remain `null`;
duration is planning information and does not change the lifecycle timer or scoring.
Bulk requests may additionally provide `schedules: [{learnerId, scheduledAt, durationMinutes?,
timezone?}]`. When present, the array must contain exactly one entry for every selected
`learnerId`, with no duplicates or extra recipients; malformed schedules fail validation before
any assignment is created. Entries are matched by ID, not position. Each entry requires an
absolute UTC `scheduledAt`; it overrides the shared instant. Duration and timezone inherit the
shared values unless overridden; an explicit per-recipient `durationMinutes: null` clears the
shared duration. The original bulk format remains valid without any new fields.

Each recipient's assignment/session pair now runs through `runSerializableWithRetry`; an
active assignment discovered on a concurrent retry remains a per-recipient `skipped` outcome.
Scope failures and the remaining recipients' partial success are unchanged. Single-create and
lifecycle idempotency keys continue to replay their original responses, including duration.
Every created session's pending `pre_start` reminder is based on that session's own instant,
exactly 24 elapsed hours earlier. Rescheduling moves only its pending reminder; changing duration
alone does not move it. This arithmetic remains UTC-based across DST boundaries.

`POST /checklist-sessions/:id/repeat` creates a **fresh** `ChecklistInstance` + `ChecklistSession`
pair for the same learner/checklist, copying `observerId`/`locationCapturePolicy`/`timezone`/`durationMinutes` from
the original -- it never reopens or mutates the original session/instance (both are terminal by
then). Only callable when the original session's own status is `completed` or `cancelled` (400
otherwise, e.g. a session still `in_progress`); because `ChecklistSession` is a 1:1 overlay,
repeating also depends on the underlying `ChecklistInstance` no longer being active -- completing
the *session* does not complete the *instance* (they are independently-lifecycled per
`ADR_CHECKLIST_SESSION_OVERLAY.md`), so a repeat attempt made before the learner actually submits
the checklist still fails with the same "already has an active assignment" 400 that a fresh manual
assignment would. Writes a `checklist_session.repeated` audit-log entry.

`DELETE /checklist-sessions/:id` (`checklistSessionsManage`, scoped by `sessionScope()`) soft-deletes a
session that has not started (`deletedAt`); a started, completed or cancelled session answers 400 and is
untouched, an unknown/out-of-scope/already-deleted one 404. In one transaction it suppresses the pending
reminders, soft-deletes the paired `ChecklistInstance` when it is still `assigned`, and appends a `deleted`
event; a `checklist_session.deleted` audit entry follows. Deleted sessions are hidden from every read
(`GET`, list, events, transitions, analytics); the event history stays append-only.

`POST /checklist-sessions/:id/message` (`checklistSessionsManage`, same scope) with `{ message }` (1..500
characters after trimming) writes the participant an in-app `Notification` (`checklist_session_message`,
data: `sessionId`, `checklistTitle`, `message` -- never feedback, scores or location) and an outbox event
`checklists.session-message-notify` for best-effort email through the same provider-neutral endpoint as
reminders (`kind: participant_message`; an unconfigured endpoint is a no-op). It appends a `message_sent` event
and a `checklist_session.message_sent` audit entry. A completed/cancelled session answers 400; more than 3
messages per session in 10 minutes answer 429. Editing time and observer stays `PATCH /checklist-sessions/:id`;
the admin UI now sends both in one request.

`GET /checklist-sessions/participants?role=learner|observer` backs both wizard entry points.
Admin/manager may select any active, undeleted user allowed by the tenant observer-eligibility setting (PR 351). PR 331 adds
`checklistSessionsCreateOwn` for instructor: a caller without management rights sees only
themselves in observer lookup and may create only with `observerId === currentUser.id` (404
otherwise). Learner lookup and single/bulk creation all use `participantLearnerScope()`: active,
undeleted users in the caller's tenant; manager callers (including manager+instructor) remain
limited to their effective Group ∪ Department DIRECT ∪ ReportingLine DIRECT scope. Search and
scope filters are intersected, never overwritten. Search supports name/email substring and
pagination.

Own-only bulk creation preflights the checklist and every learner UUID. An inaccessible checklist
or learner returns 404 before writes; existing active assignments still yield per-recipient
`skipped` outcomes. Admin/manager partial-success behavior is unchanged. Single creation verifies
the assignment's learner scope before any idempotency replay. Reusing a creation key with another
assignment or observer returns 409 rather than exposing a different session's response. If identical
keyed creations race on the unique assignment constraint, the losing request rechecks the committed
key and returns its matching response; a mismatched key/observer stays 409. A fresh single creation records `checklist_session.created`; replay does not duplicate that audit entry.
The transactional `created` session event and existing bulk audit retain the authenticated actor.
Creation rights do not grant instructor access to PATCH/cancel/repeat or another observer's
sessions.

`GET /checklists?status=published` (existing route, now accepts an optional `status` query param)
backs the wizard's checklist picker -- filters out `draft`/`archived` checklists client-side would
otherwise have to do manually. Omitting `status` preserves the prior unfiltered behavior.

PR 393: each row of `GET /checklists` also carries `creator: {id, firstName, lastName} | null` (null when the
author account was deleted) next to `createdAt`; the admin list shows both as "Created by" / "Created".

PR 394: `POST /checklists/bulk` (`checklistsCreate` roles) takes `{ action: archive | draft | publish | delete, ids[] }`
(1-100 UUIDs, duplicates ignored, own organization only) and answers `{ action, done, skipped, results[] }` with one entry
per id: `{ id, result: "done" }` or `{ id, result: "skipped", reason, message? }`. Reasons: `not_found` (also another
organization's sheet), `forbidden` (the single-sheet edit rule: author, admin, or `allowEditByAll`), `already_in_status`,
`cannot_publish` (same checks as publishing one sheet; `message` carries the cause) and `moved_to_draft` (a delete refused
because of active assignments turns the sheet into a draft instead). One audit record per changed sheet plus one
`checklist.bulk` summary record. A skipped sheet never fails the request.

PR 395: checklist folders (organization-wide tree, up to 5 levels, the root folder is level 1; `checklistsRead` roles read,
`checklistsCreate` roles write, and a learner never has access). `GET /checklist-folders` returns
`{ folders[], checklistCount }`; each folder is `{ id, parentId, name, visibleToStaff, createdBy, createdAt, canManage,
creator, checklistCount, childFolderCount, totalChecklistCount }` (direct sheets, visible direct subfolders and sheets of the visible subtree; `checklistCount` of the response is the
number of sheets the caller can see). `POST /checklist-folders` `{ name, parentId?, visibleToStaff?, color?, sharedUserIds? }` and `PATCH
/checklist-folders/:id` `{ name?, parentId?, visibleToStaff?, color?, sharedUserIds? }` (rename, move, open to staff, change colour, open to named employees; PR 515: `color` is one of purple, green, blue, orange, pink, gray, `sharedUserIds` are active staff of the organization, folders carry `color`, and `sharedUsers [{id, name}]` is returned only to those who manage the folder) answer 400 for a depth over 5 or a
move into itself or a descendant, 409 for a name already used by a sibling (compared case-insensitively), 404 for a missing,
other-organization or invisible folder and 403 when the folder is visible but not the caller's to change. Only the administrator and the
creator change a folder. A folder is visible to the administrator, to its creator and, when `visibleToStaff` is on, to every
role except the learner; a subfolder is visible only when its whole chain of parents is. `GET
/checklist-folders/:id/delete-impact` and `DELETE /checklist-folders/:id` answer `{ folders, checklists, movedToDraft[{id, title}] }`:
the deletion soft-deletes the folder, every subfolder and every sheet inside; a sheet with an active assignment is kept, turned
into a draft and moved to the root (`movedToDraft`). One audit record per operation. `GET /checklists` leaves out sheets of folders the
caller cannot see and carries `folderId` on every sheet; `PATCH /checklists/:id` accepts `folderId` (uuid, or `null` for the root) and
`POST /checklists/bulk` accepts the action `move` with `folderId` (required key, `null` = root; skip reason `already_in_folder`). The
target folder must be visible to the caller; moving a sheet needs the right to edit that sheet. A copy stays in the folder of the original.

PR 407 extends the folder library without DDL or new roles:

- `creator` is `{ id, firstName, lastName } | null`; deleted (including soft-deleted) or unnamed authors read as null.
  Folder counts exclude deleted content and invisible descendants; subtree counts also reveal no hidden sheets.
- `POST /checklists`, `POST /checklists/from-template` and `POST /checklists/from-org-template` accept optional
  `folderId` (UUID or null). Absent/null creates at root. A foreign, deleted or invisible folder answers 404 before a
  sheet is written. Placement only needs visibility, matching moving a sheet; it does not grant folder management.
- `GET /checklists?search=` trims a title substring (at most 200 characters), searches case-insensitively across
  visible folders and combines with `status`. Each row adds `folderPath: [{ id, name }]` from root to direct folder,
  or `[]` at root. Hidden/deleted folders and sheets and other tenants never enter search results.
  Each row also carries `assignmentCount` (PR 408): the number of live assignments of the sheet (status `assigned`,
  `in_progress` or `submitted`, not deleted); the library screen shows it in the "Assignments" column and sums it per folder.
- `POST /checklist-folders/bulk` accepts `{ ids: UUID[1..100], action: 'move' | 'delete', parentId?: UUID | null }`.
  Move requires an explicit `parentId`; null means root. Its target must be visible and manageable (same as single
  folder moves): missing/foreign/invisible answers 404, a visible non-manageable target 403, before any change.
  Each unique source is checked independently; results stay in input order:
  `{ action, done, skipped, results: [{ id, result: 'done' } | { id, result: 'skipped', reason }] }`.
  Reasons: `not_found` (including foreign/hidden/deleted), `forbidden`, `name_conflict`, `too_deep`, `cycle`,
  `already_in_folder`, `covered_by_parent` (selected descendant already removed with its parent).
  A delete adds `summary: { folders, checklists, movedToDraft: [{ id, title }] }`, with cascaded deletions counted once.
  Assigned sheets survive as unpinned root drafts, as for single deletion. One audit entry per request:
  `checklist.folder_bulk_move` or `checklist.folder_bulk_delete`; no per-item audit duplicates.
  A client sending a mixed sheet/folder selection uses the existing sheet bulk endpoint first, then folder bulk.

PR 397: per-sheet overrides of the organization module settings. A staff-facing sheet (`GET /checklists`, `GET /checklists/:id`, the
answers of `PATCH`, copy and create-from-template) carries `moduleSettings { thresholds { high, low } | null, resultColors { low, mid,
high } | null, feedbackVisibility | null, observers { eligibility, roles[], userIds[] } | null, defaultLocationCapturePolicy | null }` and
`hasModuleOverrides`; a `null` group means "as in the organization" (the raw `*_override` columns are never exposed, and the learner-facing
instance does not carry them). `PATCH /checklists/:id` accepts `moduleSettings` with any of the first four groups (`null` returns a group to
the organization, a group is set as a whole: both thresholds, all three `#RRGGBB` colours); geolocation stays the sheet's own
`defaultLocationCapturePolicy` (`null` = as in the organization). Checks as for the organization: 422 when the low threshold is not below the
high one, colours strictly `#RRGGBB`, 400 for observers that are not active users of the organization or an empty `selected_users` list.
Rights: the editor of the sheet changes thresholds, colours and feedback visibility; **only an administrator changes `observers`** (403
otherwise; resending the stored value is not a change). Readers use one merge, sheet over organization: the session report, PDF and XLSX
(thresholds and colours), manager analytics (a single-sheet view and the distribution use the sheet's thresholds; averages across sheets are
compared by percentage and banded by the organization's thresholds), the observer pickers and observer validation (`GET
/checklist-sessions/participants?role=observer&checklistId=` follows the sheet), the geolocation policy of a session created without an
explicit one, and what the learner sees of feedback. When an instance completes, its thresholds and colours are frozen into
`checklist_instances.report_settings`, so a later edit of the organization or sheet never repaints a finished report; instances completed
before PR 397 follow the current effective settings. A copy and an organization template keep the overrides.

`GET /checklist-sessions` and `GET /checklist-sessions/:id` now return a joined projection instead
of the bare `ChecklistSession` row: `checklist: {id, title}`, `learner: {id, firstName, lastName,
email}`, `observer: {id, firstName, lastName, email}`, and `result: {instanceStatus, percentage,
passed, scored}` sourced from the underlying `ChecklistInstance` -- this is a read-only join, not a
new persisted field, and requires no `ChecklistSession` schema change. `list()` also gained
`checklistId`, `learnerId`, `scheduledFrom`/`scheduledTo`, and `search` (matches learner name or
checklist title, case-insensitive) query filters, alongside the existing `status`/`observerId`/
`overdueOnly`/pagination filters from PR 289.

## Employee-list session import (PR 364)

`POST /checklist-sessions/import/preview` accepts multipart `file` (CSV/XLSX) and performs no
session/assignment writes. `POST /checklist-sessions/import` accepts the same file plus multipart
`settings`, a JSON string with `operationId` (UUID), `checklistId`, `observerId`, optional shared
`scheduledAt` (ISO date-time or null), `durationMinutes`, `timezone` and `locationCapturePolicy`.
There are no client-supplied learner UUIDs and no per-row scheduling fields. The checklist must be
published and the observer eligible under current workplace settings.

Owner format decision (2026-10-29, DEC-CHKS-006): exactly one column headed `email`. CSV is UTF-8
(BOM/quoted fields/CRLF accepted), XLSX has one worksheet. The limits are 1 MiB and 100 data
records including invalid/duplicate records. Header matching is case-insensitive. Email values
are trimmed and case-normalized, with the first valid occurrence retained. Invalid values,
formula-like CSV values, and non-literal Excel cells (including formula/hyperlink objects) are
skipped, never evaluated or used as identities. Invalid format, encoding, header, workbook or
limits reject the file before any session is created. XLSX ZIP inflation, XML cell/row counts and
row addresses are bounded before ExcelJS loads the workbook; rejected long text is truncated in
the response. File-error messages use stable `session_import.*` codes.

Both endpoints require `checklistSessionsImport` (admin/manager/instructor/mentor; learner 403).
Every email lookup uses active, non-deleted users in the tenant intersected with
`participantLearnerScope()`. An unknown, inactive, foreign-tenant or out-of-team email returns the
same `outside_scope` reason, with no employee ID/name. Preview is advisory: import re-parses the
file and rechecks the scope, then checks the user again inside each mutation transaction. An
instructor can import employees across the organization but must be the observer, under the
existing `assertSessionCreationObserver()` rule. Self-observation is skipped per row.

Preview returns `{ready, skipped, rows}`. Each row carries its one-based record number (header is
record 1), normalized email, `status: ready|skipped`, optional reason and an employee label only
when accessible. Import returns `{created, skipped, failed: 0, rows, results}`; created rows add
`sessionId`, and `results` contains the created session identifiers for the existing wizard.
Reasons: `invalid_email`, `duplicate`, `outside_scope`, `self_observer`, `active_assignment`,
`scope_changed`. The displayed report uses these exact server results and localized reasons.

Each accepted row reuses normal assignment/session creation, snapshot capture, reminders and
notifications in a single Serializable transaction. An active assignment skips that recipient;
an unexpected failure aborts the current row without an orphan pair, while previously committed
rows remain. Retrying the same file/settings with the same actor-scoped `operationId` replays
already-created row IDs even if those sessions have since completed. Changed file/settings with
that operation ID return 409. Skipped/inaccessible rows are revalidated on retry; no cached result
bypasses the current scope. Idempotency uses the existing `ChecklistIdempotencyKey` store, not a
new import entity. Files are not retained. Each completed import request audits
`checklist_session.imported` with actor, checklist, operation ID and created/skipped/total counts;
no raw file, emails or employee names are recorded in audit metadata.

## Session summary export (PR 373)

`GET /checklist-sessions/export/summary?ids=<comma-separated UUIDs>&format=xlsx|csv`
returns JSON `{ filename, csv, rows, rowCount, sessionIds, layout }`. `format` defaults to `xlsx`;
`ids` must contain 1–50 distinct session UUIDs from one checklist. The complete selection must be
completed, non-deleted sessions with non-deleted instances and visible results. The controller
uses `checklistSessionsRead`, the report's `sessionScope()` and `feedbackVisibility`; no new
policy or tenant parameter is introduced. A foreign, missing, deleted or outside-scope ID rejects
the entire request with 404 before any reports are returned. A hidden learner result gives 403;
incomplete sessions or mixed checklists give 400. Existing list/analytics exports keep their
existing independent policies.

The server reuses `getReport` and the shared report score module. An individual observation keeps
its authoritative report percentage; the overall column sums earned/maximum points and derives
its percentage on the server. Unscored observations and skipped criteria do not invent zero
percentages. Different employees, calculation formulas or sheet structures have separate blocks,
so changed criterion text is not silently compared as the same question. Observation columns are
ordered by actual start (fallback: completion, planned start), then session UUID. Per-observation
dates use the session timezone; aggregate header periods are explicitly UTC.

Rows follow the reference: blank row 1, title A2, sheet/periods/employee/observer at rows 3–7,
"Overall score" at row 9 (B9:C9 merged), observation information, all ordered context fields
(including the configured location field), results, numbered groups and criteria, then enabled
feedback. A session has one learner: that person is the group-members row. Departments and
context come from the report; exact geolocation and signed photo URLs are never fetched or exported; emails are not included
in the exported table. Criteria include their scale label and comment in the observation cell. At most
`MAX_EXPORT_ROWS` (5000) input criterion/group/context rows and 5000 output rows are allowed;
limits reject instead of truncating.

`layout` supplies presentation metadata, not executable formulas. The browser renders
`Worksheet 1` with A=45, remaining columns=16, rows 1–9 frozen, wrap, merged headings and grey
`E0E0E0` bold headers. Criterion rows have no score-colour fill. The browser calculates no scores.
XLSX values are typed text/numbers, never formulas/hyperlinks. CSV is generated on the server with
UTF-8 BOM, RFC-4180 quoting and formula neutralization, including leading whitespace/control
characters. RU/EN/KK/ZH headings use the authenticated user's locale.

The selection's scope/deletion is checked again after building the table. A successful response
requires a durable `checklist_session.summary_exported` audit write containing the actor,
ordered session IDs, format, locale and row count; no feedback, context values or scores are put
in audit metadata. A failed audit returns no export. The report page offers Excel/CSV only for
completed sessions, disables both actions while exporting and shows localized retry/access/limit
errors. Selecting several sessions in the interface belongs to PR 375; this endpoint already
supports the bounded explicit selection.
