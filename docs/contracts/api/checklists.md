# Checklists and workplace training

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Settings, sessions, criteria and scoring, reminders, admin API, scales, builder, observer, analytics, privacy and audit.

## Checklist workplace-training settings

`GET/PATCH /checklists/workplace-settings` is tenant-scoped configuration for the planned Checklist
"workplace training session" mode (`docs/archive/completed-plans/CHECKLIST_WORKPLACE_TRAINING_IMPLEMENTATION_PLAN.md`,
`docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md`). `organizationId` always comes from the
authenticated caller, never a request parameter or body field. A tenant that has never written a
settings row reads back documented safe defaults instead of a 404: `moduleEnabled=false`,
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

## Checklist evaluation scales (PR 293)

PR 343/344 additions: `POST /checklist-scales/:id/copy` (optional `{ name }`, default `<name> (copy)`) creates
an independent, active, non-default scale with the same levels -- the way to change a scale that is in use or
the default one. Responses carry `inUse` (see the "used" rule below) and `isDefault`. Every organization has at
most one protected default "Yes/No" scale (two levels, 0 and 100 points, text in the language of the user who
first opened the library): `GET /checklist-scales` creates it idempotently, lists it first, and `PATCH`,
`archive` and `DELETE` on it answer 400. PR 358 makes the criterion's resolved scale the scoring
source: the selected level's `score` is earned points, and the greatest level score is the maximum.
It takes precedence over the checklist's `scoringMode`/`scaleLevels`. Without a criterion scale,
the existing checklist-level scale, `sum_points` and `all_required` behavior is unchanged.

PR 416 adds the checklist mode `scoringMode='none'` ("Without points"; Prisma enum value added by migration
`20261103140000_checklist_scoring_mode_none`). Such a sheet never has a score: `totalScore`/`maxScore` stay 0,
`scored=false`, `percentage=0`, `passed=false` and the pass threshold is ignored, whichever formula a session
uses. A criterion may still have a scale as a set of answers; its points are not counted. Completion still
requires every required criterion to be answered. The session report carries `summary.scoringMode`
(`passed=null`, criterion `score`/`maxScore` = `null`, group `percentage=null`) and the PDF prints "Completed" and the
number of answered criteria instead of the ring, points and verdict. `result.withoutPoints` on a session
projection lets lists say "Completed" instead of "Not scored". Assigned checks keep the mode frozen in their
snapshot; changing the sheet mode never touches them.

Tenant-scoped, reusable evaluation scale library (`GET/POST /checklist-scales`, `GET/PATCH/DELETE
/checklist-scales/:id`, `POST /checklist-scales/:id/archive`) -- coexists with, and never touches,
the pre-existing per-checklist `scoringMode='scale'` + `Checklist.scaleLevels` JSON mechanism.
A `ChecklistScale` has ordered `ChecklistScaleLevel` rows (`value`/`label`/`score`); a
`ChecklistItem` optionally references one via `scaleId` (per-criterion, not per-checklist -- this
is deliberately independent of `scoringMode`, which stays checklist-level). Create/update always
replace the full level set (never a partial per-level patch -- levels have no identity a caller
can address individually); a scale needs at least 2 levels, and level `value`s must be unique
within the scale.

Lifecycle is create/edit/archive, plus `DELETE /checklist-scales/:id` (204) only while no
`ChecklistItem` in any checklist references the scale; otherwise 409 and the caller must archive
instead (`ChecklistItem.scaleId` is a `RESTRICT` foreign key). PR 369 permits editing a scale
already used by assigned checklists: new/not-yet-started sessions use the updated definition,
while sessions already started or finished retain their snapshot. Archived and protected default
scales cannot be edited (400); default scales cannot be archived or deleted. Copy creates an
independent active scale. Archiving keeps the levels and existing references intact; it hides the
scale from selection for new checklists. Repeated archive is idempotent.

PR 404 adds library metadata to list/get responses: `createdBy`, `createdAt`, `creator`
(`id`, `firstName`, `lastName`, or null), `usageCount` (distinct referencing checklists, not criteria),
and `usedByChecklists` (`id`, `title`). Queries are batched and scoped to the organization.
Usage counts include all references that can prevent deletion; links exclude deleted sheets and
sheets in folders the caller cannot see, using the existing folder-tree visibility policy.
`inUse` keeps its prior meaning: used by an assigned checklist. No new endpoints or permissions.

The standalone library is `/admin/checklists/scales`, with `/new` and `/:scaleId` pages. It is a
third checklist tab, with no new sidebar item. Admins/managers manage scales; instructor and mentor
library routes (`/instructor/checklists/scales`, `/mentor/scales`) expose a read-only view. The API
continues to enforce existing `checklistsRead`/`checklistsCreate` policies (observer authoring
permissions used by the old builder are not revoked). The standalone page and the builder dialog
share `ScaleEditor`: 255-character name, ordered levels, scores and colours, common validation.
The page adds a live preview, usage links, archive/delete confirmation and server-error recovery;
a failed save retains the draft. Successful saves navigate to a freshly loaded list with a status
message. The existing builder reloads scale choices when opened or after dialog changes; archive
filters still apply. The Answer Sets switch opens the separate reusable feedback-answer library (PR 405).

Snapshot integration: at assignment time (`ChecklistsService.assignChecklist`/
`bulkAssignChecklist`, and the legacy pre-snapshot fallback path), every item's `scaleId` is
resolved against the live `ChecklistScale` table exactly once and embedded into the instance's
`templateSnapshot` as `scale: {id, name, levels}`. This is the *only* place a live scale lookup
happens -- every reader (scoring, review, display) reads the already-resolved `scale` back out of
the snapshot, never re-queries `ChecklistScale`, so a later edit or archival of the scale can never
retroactively change an already-assigned instance. `POST /checklists/:checklistId/instances`
(publish-time validation, via `updateChecklist`/`ensurePublishable`) rejects publishing a checklist
whose items reference an archived scale (400) -- this only blocks a *new* publish attempt; a
checklist that was already published while its scale was still active keeps working exactly as
before, since its instances already snapshotted the scale as it looked at assignment time.

PR 358 scoring/completion details:
- `scaleLevel` must match a value in this criterion's frozen `scale.levels`; a value belonging
  only to another criterion or the live scale is rejected with 400 before the result is written.
- A selected zero-score level (including "No") is a valid answer and satisfies the answer
  requirement; photo evidence is still required when configured. It is reviewed normally and
  must not be auto-skipped. Missing or invalid levels do not satisfy the criterion.
- Each non-skipped criterion contributes its own earned/max multiplied by its weight. Rejected
  answers earn zero; explicit/automatic skips exclude both earned and max. Recalculation reads
  level scores from the immutable snapshot, not a submitted point value or today's scale library.
  The `criteria` formula continues to count each valid selection, including zero-score levels,
  once without weights. Assignment and bulk assignment seed the same per-criterion maximum.
- `POST /checklists/:checklistId/items` with omitted `scaleId` idempotently obtains the tenant's
  protected Yes/No scale and stores its ID. First creation follows the caller's locale. Explicit
  `scaleId: null` opts into the legacy checklist scoring; existing criteria, template/group copies
  and snapshots are not backfilled. PR 414: the checklist editor always sends `scaleId: null` when it
  adds a criterion (the scale is a per-criterion switch there), so criteria created in the editor have
  no scale until the switch is turned on; the API default for an omitted `scaleId` is unchanged. `PATCH` omission retains the current reference.
- PR 457: the explanation rule can also be set once on an evaluation scale. `POST /checklist-scales` and `PATCH
  /checklist-scales/:id` accept `noteRule` (`off` | `on_answers`), `noteAnswers` (level values of that scale as strings,
  at least one when `on_answers`, 400 otherwise) and `noteRequired`; list/get return the three fields (columns
  `note_rule`, `note_answers`, `note_required` of `checklist_scales`, default `off`; the default Yes/No scale keeps
  `off`). `copy` copies the rule; editing the levels drops answers that are no longer levels and switches a rule left
  without answers off. A criterion created without `noteRule`/`noteAnswers`/`noteRequired`, or switched to another
  scale while its rule is `off` and the request sets none, takes the scale's rule; criteria that already exist do
  not change when the scale's rule changes. `POST /checklist-items/:id/apply-note-rule` (`checklistsCreate`, editor of
  the sheet) copies the criterion's `noteRule`, `noteAnswers` and `noteRequired` to the other non-deleted criteria of the
  same checklist with the same scale in one statement and answers `{ updated }` (400 when the criterion has no scale);
  started sessions keep their snapshot.
- PR 415: `POST /checklists/:checklistId/items` and `PATCH /checklist-items/:id` accept `description` (up to 2000
  characters, `null` clears), `descriptionEnabled`, `noteRule` (`off` | `always` | `on_answers`), `noteAnswers`
  (strings: level values such as `"2"`, and `"unchecked"` for a plain tick box; at most 50) and `noteRequired`.
  `on_answers` needs at least one answer (400 otherwise) and a level must exist in the criterion's scale. The
  fields are part of the frozen snapshot, are copied with a criterion, group, sheet, template and organization
  template, and default to "description off, rule `off`" for everything saved earlier. The explanation is the
  result's existing `comment`. `PATCH /checklist-instances/:id/items/:itemId` answers 400 `An explanation is
  required for the criterion "<text>"` when the rule requires an explanation for the answer being saved (or for the
  answer already on file when only the comment is saved) and the comment is empty; completion, `finish` and
  session completion treat such a criterion as unanswered. Reports (screen, PDF, CSV) already print the comment
  next to the answer; the description is never printed as an answer.
- Comment/photo metadata-only result saves retain the answer, points and skip/review state; a
  comment before an answer does not invent a selected level. Answer changes still reset review.
- No migration, background job or read-time recomputation rewrites completed scores or reports.
  The existing explicit, audited administrator recalculation remains available and uses the
  frozen criterion definitions, even for a snapshot created before this correction. Changing or
  archiving a live scale never replaces those definitions. No existing snapshot is rewritten.

No new role policies -- `checklist-scales` routes reuse `checklistsRead` (list/get) and
`checklistsCreate` (create/update/archive), the same policies that already gate checklist/item
CRUD, since managing the scale library is the same class of action as managing checklists
themselves.

## Checklist feedback section and answer sets (PR 405)

The «Обратная связь» section of a sheet is configurable. `Checklist.feedbackLayout` (JSON, `null` = the classic three text fields
`strengths`, `developmentAreas`, `nextSteps`) is set through `feedbackLayout` on `POST /checklists` and `PATCH /checklists/:id`
(`null` resets to the classic fields). Shape: `{ title?: string, fields: Field[], sections: Section[] }` (root title up to 255 characters; absent = localized Feedback heading), a section is
`{ id, title, fields, sections }` nested at most 3 levels, a field is `{ id, kind: 'text' | 'choice', title, required, answerSetId?, multiple?, builtin? }`.
Ids are `[A-Za-z0-9_-]{1,64}` and unique in the layout; at most 30 fields and 30 sections; a `choice` field needs `answerSetId`; an untitled
field is allowed only for a built-in field (`id` equal to `builtin`), whose title the client localizes. Every referenced answer set must belong to the
organization and be active (a sheet may keep an archived set it already used); otherwise `400`.

**Answer sets** (`GET/POST /checklist-answer-sets`, `GET/PATCH/DELETE /checklist-answer-sets/:id`, `POST /checklist-answer-sets/:id/archive`,
`POST /checklist-answer-sets/:id/copy`) are a separate library, not scales: `{ name, options: [{ id, name, description }] }` with 1-50 options and no
scores or colours. Responses add `inUse`, `usageCount` and `usedByChecklists` (sheet titles for administrators only; everyone else gets `[]`).
Edits and archiving are allowed while sheets use the set (a started or finished session keeps its snapshot copy; a session that has not started yet picks
up the edit, like scales in PR 369); `DELETE` (204) is refused with `409` while a sheet's layout references the set. Reads reuse
`checklistsRead`, writes `checklistsCreate`; audit actions `checklist_answer_set.created|updated|archived|deleted|copied`.

**Block appearance (PR 422).** `Checklist.appearance` (JSON, `null` = the standard look) is set through `appearance` on `POST /checklists` and
`PATCH /checklists/:id` (`null` clears it) and is returned on the checklist. Shape: `{ blocks?: { header|info|group|item|feedback: Style }, overrides?: { [groupOrItemId]: Style } }`,
where `Style` is `{ color?, background?, borderColor?: "#RRGGBB", borderWidth?: 0-4, radius?: 0|6|12|20, padding?: 8|12|16|24 }`. The server does not reject
other values, it cuts them (unknown kinds, non-UUID override keys, colours that are not `#RRGGBB`, numbers outside the sets); a document over 40000
characters answers `400`. A copy of a sheet and an organization template keep `blocks` but not `overrides` (their ids belong to the original
sheet). Assigning freezes `appearance` into the instance snapshot; older snapshots read as the standard look. The report PDF does not repeat it. PR 442: `feedback` is the look of the whole feedback section (no override, one instance); a look saved without it reads as before.

**Snapshot and answers.** Assigning freezes `feedbackLayout` and the used answer sets (`feedbackAnswerSets`) into the instance snapshot; a snapshot made
before PR 405 reads as the classic fields (required only when `feedbackRequired`). `PATCH /checklist-sessions/:id/feedback` accepts, besides the
three classic keys, `answers: { [fieldId]: string | string[] | null }` (text, or option ids of a choice field; `null` or an empty list clears),
validated against the frozen layout: unknown field, wrong value kind, text over 4000 characters, an unknown option or several options for a single choice
field answer `400`; any answer while the section is off also answers `400`. The stored `feedbackAnswers` (JSON by field id) is returned on the session; the
classic keys are still mirrored into `strengths` / `developmentAreas` / `nextSteps`. Completing a session requires every `required` field of the frozen
layout (`422`); a sheet without a layout keeps the PR 368 rule (strengths and development areas when `feedbackRequired`). Session detail adds
`feedback: { layout, answerSets } | null`, the report adds `feedbackForm: { layout, answerSets, answers } | null` next to the legacy `feedback`. The
learner mask hides `feedbackAnswers` together with the classic fields. Copying a sheet and saving/using an organization template carry the layout; a template
drops choice fields whose answer set has been deleted since. PDF, XLSX/CSV and the screens render sections and answers from this frozen data, including choice names and descriptions; exported rows distinguish fields with different section paths. Default layouts retain the classic export shape.

**Authoring and reading.** The sheet editor provides an editable root heading, text/choice fields, per-field requiredness,
sections nested up to three levels, sibling drag ordering with keyboard/button alternatives, deletion and reset to defaults.
The old global feedback-required toggle applies to the default layout; a custom layout uses each field's required flag.
The Answer Sets switch under Evaluation Scales opens `/admin/checklists/answer-sets`,
`/instructor/checklists/answer-sets` or `/mentor/answer-sets`; `/new` and `/:setId` provide standalone editors.
Archived sets are read-only (copy to edit); failed saves retain the draft. The preview uses the current draft and never submits answers.
The observer saves custom answers after 800 ms idle or with Save feedback; optimistic versions and explicit retry on failure remain.
Completion stays blocked until mandatory answers are saved. Session reports, PDF, CSV/XLSX and the learner's permitted result
view use the snapshot layout and option descriptions; user-authored labels are never translated, defaults support RU/EN/KK/ZH.

## Checklist description formatting (PR 420)

The existing description strings of a sheet, criterion hint and checklist-level scale levels accept limited inline markup.
No DDL or permission changes: sheet editing and snapshots retain their existing rules. PR 427 extends this contract to author content below; answers remain plain text. Creation/update of sheets, hints and organization-template descriptions sanitize input on the server.
Allowed output consists of paragraphs/line breaks, strong, emphasis, underline and spans with `font-size` (14, 16, 20 or 26 px),
`color` (`#RRGGBB`) and `text-transform: uppercase`. Source character case is preserved. Scripts, foreign namespaces,
links, images, event attributes and other styles are removed; Word emphasis is normalized. The same parser is used for
safe display of historical stored strings; React text nodes render the result, with no raw HTML insertion.
Text alignment (PR 438) is one value per field, stored on the wrapping paragraph as `<p style="text-align:center|right|justify">`;
left is the default and is never written, so stored texts are unchanged, and any other `text-align` value is dropped. No DDL.

Limits are checked after sanitization against displayed text: 2000 characters for sheet/hint/template descriptions, 500 for
scale-level descriptions. Raw and sanitized markup are bounded to 24000 characters. Plain strings continue to display as
plain text, including line breaks; unformatted editor output stays a plain string.

The author selects text and opens a formatting dialog by right-click, long press, Shift+F10 or the menu key.
Ctrl+B/I/U work in the editor. Without a selection the native context menu is retained; Esc closes formatting and restores
the selection (including inside the criterion dialog). Five presets meet AA contrast on white; a custom low-contrast colour
shows a warning and remains selectable. Controls support RU/EN/KK/ZH and narrow viewports.

Session reports add optional `checklist.description`, criterion `description` and `levelDescription`, sourced from the
assignment snapshot and omitted while result visibility hides the report. Preview, learner cards, session conduct and
report views render these styles. PDF includes a description section with the same emphasis, case, size and colour;
CSV/XLSX append description rows as plain displayed text. Old reports without descriptions retain the previous layout.

## Checklist author text fields (PR 427)

`@lms/shared/rich-text` provides `richTextSchema(limit, minimum)` and `plainText`. The existing safe markup contract now
also covers sheet/template titles (200 visible characters), group titles and general-information labels (120), criterion
text (500), extra-photo captions (200), feedback section/field titles (255) and answer-option descriptions (2000).
Required titles/labels must contain visible non-whitespace text after sanitization. The 24000-character raw/output bound
is independent of visible-text limits. Answer-option names, answers, comments and context values retain their previous
plain-text contracts (PR 428 is separate). Existing plain strings and assigned snapshots are not migrated or rewritten.

PR 429 extends the same sanitized markup contract to descriptions and messages of other modules: course (1000), lesson
(1000), course material (1000), assessment description and pass/fail messages (2000), group (500), department (1000)
and position (1000) descriptions. Entity names stay plain text; certificates, emails, lists and search use `plainText`.
Legacy plain strings are returned unchanged.

PR 430 brings the same formatting window to longread blocks. A text run (`runs` of paragraph, heading, quote, note, list
items and table cells) may now carry `color` (`#RRGGBB`), `size` (one of 14, 16, 20, 26) and `uppercase` next to the
existing `bold`, `italic`, `underline`, `code` and `href`; any other value is rejected. Captions of quote, image, audio,
video and embed blocks and the text and hint of an exercise (`text` of a longread question, `hint` of the exercise block)
use the sanitized markup contract of `richTextSchema` (visible-length limits unchanged). Old documents with plain strings
and runs without styles stay valid and are shown unchanged.

PR 439 adds the optional `align` (`center`, `right` or `justify`) to the content of paragraph, heading, quote, note and list
blocks (one value per block; left is the default and is never stored, any other value is rejected, table cells have none).
Old blocks stay valid. Where text alignment works: sheet and other-module descriptions that use `RichText` (PR 438), longread
text blocks in the editor and the reader, and the descriptions in the PDF session report (centre, right, justify with the
last line left). Lists, tables of contents, e-mails and XLSX cells keep plain text.

`RichTextField` supports single-line and multiline author fields using the same localized formatting controls. Single-line
Enter inserts no paragraph and pasted lines are joined with spaces. Inline rename retains commit-on-blur/Enter, Escape,
retry and validation; opening formatting does not commit the field. Read-only author fields disable editing explicitly.
`RichText` renders allowed marks in page titles, criteria, context labels, feedback, captions, preview and session reports.
PDF uses the same marks and width-aware measurement in headings and table cells. Lists, selectors, accessible names,
reminder messages and CSV/XLSX cells use visible plain text. Name search and client sorting operate on visible text;
server session search selects tenant-scoped title/id candidates before applying the existing authorized paginated query.
Copies, organization templates and assignment snapshots preserve markup as string content; later edits do not relabel
existing snapshots. No role, scoring or database-schema changes are introduced.

## Checklist observation-sheet builder (PR 296)

Backend for the admin "Observation Sheet Builder" screen -- criterion grouping, an observer-filled
"general info" step, and two checklist-level defaults that feed the session wizard/employee
pre-session view. No new role policies: every new/extended route below reuses `checklistsRead`
(list) and `checklistsCreate` (create/update/copy), the same policies that already gate
checklist/item CRUD.

**Checklist-level settings** (`POST/PATCH /checklists`, `POST/PATCH /checklists/:id`, extended,
not new routes): `contextFields` (`{id, label, type: 'text'|'textarea'|'date', required, order}[]`,
max 20 -- observer-filled fields shown before a session's criteria; a `select` field type is a
deliberately deferred gap, see the implementation plan), `defaultLocationCapturePolicy` (nullable
`off`/`optional`/`required` -- a per-checklist override of the org-wide
`ChecklistWorkplaceSettings.defaultGeolocationPolicy`; not yet consumed by the session-create
wizard's own default, storage only in this PR), `preSessionVisibility` (`full`/`structure_only`/
`none`, defaults to `structure_only` -- a new axis distinct from `ChecklistFeedbackVisibility`,
which governs when *feedback* becomes visible after a session; this one governs the sheet's
*structure* beforehand. Not yet consumed by any employee-facing screen -- storage only in this
PR, consumption is PR 298's scope).

**Access mode (PR 353)** (same checklist create/update routes, copied by `POST /checklists/:id/copy`):
`accessMode` is `assigned` (default; the checklist reaches people only through assignments and
observation sessions, exactly as before) or `free` (a published checklist that any signed-in user of
the organization starts for themselves). It affects only catalog visibility and self-start and is not
frozen into `templateSnapshot`. `GET /checklists/free` (policy `checklistsStartFree`, every role)
returns the caller's organization's published, non-deleted `free` checklists as
`{ id, title, description, itemCount, activeInstanceId, activeInstanceStatus }` -- never the criteria
themselves; `activeInstanceId` is the caller's own unfinished instance (`assigned`, `in_progress` or
`submitted`) or `null`. `POST /checklists/:id/start` (same policy, no body) creates a
`ChecklistInstance` whose `userId` and `assignedBy` are always the caller, with no due date, reviewer
or session; if the caller already has an unfinished instance of that checklist it is returned
instead (idempotent, serialised by a per-(checklist, user) advisory lock so parallel requests create
exactly one). A checklist that is not `free`, not published, deleted or in another organization
answers 404. Switching a checklist from `free` back to `assigned` removes it from the catalog but
keeps instances already started; a completed instance does not block starting a new one. Audit
action `checklist_instance.started_free` is written only when an instance is created.

PR 354 adds `pinned` (boolean, default `false`) to the checklist and to each catalog entry; the
catalog orders pinned checklists first, then by title. `PATCH /checklists/:id` accepts `pinned`: a
new pin needs a published `free` checklist (otherwise 400) and at most 8 pinned checklists per
organization (`MAX_PINNED_CHECKLISTS`; the 9th answers 409, serialised by a per-organization
advisory lock so parallel requests cannot exceed it); unpinning is always allowed. A checklist that
stops being `free` or published is unpinned in the same update, and a copy is never pinned.

PR 355 adds an optional cover image. `POST /checklists/:id/cover` (`checklistsCreate`, multipart
field `file`) accepts JPEG, PNG, GIF or WEBP up to `MAX_BUFFERED_UPLOAD_SIZE_BYTES` (the same limits
as item photos); the content signature is checked, so a renamed or mislabelled file is 400. A new
cover replaces the previous one (the old object is deleted best-effort); `DELETE
/checklists/:id/cover` removes it. `GET /checklists/:id/cover` (any authenticated role) returns
`{ url, expiresIn }`, a signed URL valid for 300 seconds: staff get the cover of any checklist of
their organization, a learner only that of a published `free` checklist or of one assigned to them;
anything else, another tenant or a checklist without a cover is 404. The storage key and MIME type
are never in an API payload: checklists and catalog entries carry only `coverUpdatedAt` (ISO
timestamp or `null`), which is also the client's cache key. A copy of a checklist gets its own cover object (the storage
object is copied, never shared; if storage fails the copy is created without a cover). The
"By assignment" / "Free access" / "On the panel" label is computed by clients from `accessMode`
and `pinned`; it is not stored. Audit actions `checklist.cover_updated` and `checklist.cover_removed`.

PR 421 adds up to 6 extra pictures per checklist, shown to the employee during the pass. `POST
/checklists/:id/photos` (`checklistsCreate`, multipart `file` plus optional `caption`, at most 200
characters) takes the same image types, limits and signature check as the cover; a seventh picture is 409. PR 432
logs three timed steps per upload (received, stored, saved); the web client waits up to 180 s for a multipart upload.
`PATCH /checklists/:id/photos/:photoId` changes the caption, `PUT /checklists/:id/photos/order` with
`{ ids }` (every picture exactly once) sets the order, `DELETE /checklists/:id/photos/:photoId` removes one
(the object is deleted best-effort). `GET /checklists/:id/photos/:photoId/file` returns the bytes with the
cover's visibility (staff: any checklist of their organization; a learner: a published `free` checklist or one
assigned to them; anything else is 404) and the cover's headers (`ETag` is `updatedAt` in milliseconds). Checklist
payloads (staff and learner) carry `photos: [{ id, caption, order, updatedAt }]`; the storage key and MIME type
never leave the server. A copy of a checklist gets its own copy of every picture (best effort); organization
templates, like the cover, do not carry pictures. Audit actions `checklist.photo_added` and `checklist.photo_removed`.

PR 400: the browser never opens the storage. `GET /checklists/:id/cover/file` (same roles and visibility
as `GET /checklists/:id/cover`) and `GET /checklist-instances/:instanceId/items/:itemId/photo/file` (same
access rules and the same `checklist_evidence.accessed` audit entry as the signed-URL photo route) return
the image bytes read by the API: `Content-Type` of the stored image, `Cache-Control: private, no-cache`,
`X-Content-Type-Options: nosniff` and an `ETag` (cover: `coverUpdatedAt` in milliseconds; photo: the storage
key, which changes with every replaced photo); a matching `If-None-Match` is 304 without a body. A missing
object or an object over `MAX_BUFFERED_UPLOAD_SIZE_BYTES` is 404. The web client uses these routes and shows
the bytes through a `blob:` URL; the signed-URL routes stay for API clients and are not used by the page.

PR 406а: `DELETE /checklist-instances/:instanceId/items/:itemId/photo` removes the photo of a criterion while
the instance is open. Same roles and writability rules as `POST .../photo` (the executor, the assigned
observer of a session, privileged roles; another tenant's instance, a completed instance or a foreign user is
rejected like for an answer write). The answer itself stays; the four photo columns are cleared, the storage
object is deleted best-effort, the instance is recomputed (a required photo makes the criterion unanswered
again) and the updated instance is returned. A criterion without a photo is 404. Audit action
`checklist_evidence.removed` with the item id in the metadata. People who fill a sheet never see points on
answer buttons; points stay in results, reports, PDF and analytics.

PR 509: voice recordings of the comment of an answer (the server side; the screen is PR 510). Table `checklist_voice_notes`
(organization, check, criterion, place `answer | reviewer_comment | summary`, private storage key and type, length, size, author, date;
only `answer` is used now). `POST /checklist-instances/:instanceId/items/:itemId/voice-notes` is multipart: `file` and `durationMs`
(and an optional `replaceId`, the author's earlier recording to swap out in the same step). Accepted by content, not name: `audio/webm`,
`audio/ogg`, `audio/mp4` (the types browsers record; codec parameters are dropped), up to 4 MiB, 0.3 s to 2 minutes, at most 3 recordings
per comment (409 beyond that); other type or mismatching content 400. Since PR 510 a recording may come before the answer (a required explanation is what makes an answer wait): it only has to belong to a criterion of this very check (otherwise 404), and a recording of the answer's comment counts as the explanation, both when the answer is saved (`PATCH .../items/:itemId`) and when the check is finished. Writing follows `POST .../photo`
(the executor, the assigned observer of a session, privileged roles with reviewer access; a finished or expired check, another organization
or another session is rejected like for an answer write). `GET /checklist-instances/:instanceId/voice-notes` lists the recordings
(`id, itemId, place, durationMs, sizeBytes, createdBy, createdAt`, never the key); `GET .../voice-notes/:noteId/file` returns the bytes read
by the API (`Cache-Control: private, no-cache`, `nosniff`, `ETag`, 304 on a matching `If-None-Match`; no stored public link; the executor or a
reviewer, another employee 403); `DELETE .../voice-notes/:noteId` is for the author only and only while the check is open. Listening is not
logged; audit actions `checklist_voice_note.added` and `checklist_voice_note.removed`. The recordings of a result deleted by an administrator
are 404 like the rest of it (and come back with a restored result); the rows go with the check. The same four operations exist for a guest
under `/public/checklists/:token/passes/:instanceId/...` with the pass key (`POST .../items/:itemId/voice-notes` has its own per-address
limit, 40 per 15 minutes; the other three share the pass limit). The length and count limits are constants of the server for now; PR 511
turns them and the on/off switch into settings.

PR 512: recordings exist in three places, set by the optional multipart field `place` (`answer` by default, `reviewer_comment`, `summary`) and, for `summary`, `field` (`strengths | developmentAreas | nextSteps`); the list answers `field` too. `POST .../items/:itemId/voice-notes` accepts `answer` and `reviewer_comment` (a reviewer's comment is written by a role with `checklistReviewWrite` that passes the reviewer access check, and only while the check is `submitted`, otherwise `400`; an answer recording of a reviewer is not allowed, `404` for a role without review rights); the new `POST /checklist-instances/:instanceId/voice-notes` takes only `place = summary` with `field` and no criterion and is written by the session's observer like the closing texts. The limits (count, length) apply per comment: per criterion and place, or per closing text. `DELETE` picks the actor by the place of the recording (a reviewer's recording is deleted by its author while the check is `submitted`). A guest can only record the `answer` place (`400` otherwise). The session and self-check reports carry, per criterion, `voice: { answer, reviewer }` (`{ count, seconds }` or `null`) and, for a session, `feedbackVoice: { strengths, developmentAreas, nextSteps }`; the audio itself comes only from the voice-notes endpoints with the same read rule, so those who may open the report may hear it. The PDF shows the mark "есть звуковая запись, N сек." instead of audio, and the notes export of the analytics (Excel/CSV) has an extra column with the same mark.

PR 511: dictation and voice recording are settings. The organization (`GET`/`PATCH /organizations/:id/voice`, administrator) holds `{ dictationEnabled (default true), voiceNotesEnabled (default false), maxSeconds (5–120, default 120), perComment (1–3, default 3), version }`; `PATCH` must send the `version` it read and answers `409` when it is stale, otherwise the version grows by one; audit `organization.voice_policy_updated` with `before` and `after` when something changed. A checklist carries `dictationMode` and `voiceNotesMode` (`inherit | on | off`, default `inherit`) in the create and update bodies and answers; changing one to `on` while the organization has that mode off is `400`, and a mode that is already `on` can still be saved later. The effective result is "the organization allows AND the checklist did not say `off`". `GET /checklists/input-policy` gives the builder `{ dictationEnabled, voiceNotesEnabled, maxSeconds, perComment }`. `GET /checklist-instances/:instanceId/voice-settings` (and `GET /public/checklists/:token/passes/:instanceId/voice-settings` with the pass key) answers `{ dictation, voiceNotes, maxSeconds, perComment }`; a kiosk session may not ask and the screen then keeps the defaults (dictation on, recording off). The server enforces it on upload: recording off is `403`, a recording longer than `maxSeconds` is `400`, more than `perComment` per comment is `409` (checked before the file is stored and again at the final write). Recordings already made can still be listed, heard and deleted whatever the setting says.

PR 406б: `POST /checklist-instances/:instanceId/finish` is the explicit end of a self-filled sheet (an
instance without an observer session). The last answer no longer completes such an instance: it stays
`in_progress` until the executor (or a privileged role that can access the instance) calls finish. Allowed
only while the status is `assigned` or `in_progress` (otherwise 409 "already finished"); a session instance is
400 (it is completed through its session). When a required criterion is unanswered the answer is 409 with
`missingItemIds`. A sheet with `requiresReview` goes to `submitted` ("Send for review"), otherwise to
`completed` with the score, report settings and `completedAt` frozen as before. Another user is 403, another
tenant 404. Audit action `checklist_instance.finished`. Observer sessions keep the automatic rule.

PR 477: hand-over of a self-filled check to a colleague (a relay, one executor at a time; a session is
handed over by changing its observer). The executor of an instance is `ChecklistInstance.userId`, so the
hand-over moves that id; answers and photos stay on the instance.
- `GET /checklist-instances/:instanceId/transfer-candidates` returns `[{ id, firstName, lastName }]` (no email),
  at most 200, ordered by last name: active users of the organization who share a current department
  membership (`effectiveTo IS NULL`) with the current executor, never the executor. An executor without a
  department, a finished check, a session and a guest pass give `[]`.
- `POST /checklist-instances/:instanceId/transfer` with `{ toUserId, note?, expectedUpdatedAt? }` (strict; `note`
  trimmed, at most 500 characters; `expectedUpdatedAt` is the `updatedAt` of the instance the screen has seen).
  Answer `{ id, userId }` (the new executor). Allowed only while the status is `assigned` or `in_progress`
  (finished: 409). A session is 400, a guest pass is 400, handing to the executor is 400, a recipient who is not
  a colleague (other department, other organization, blocked or deleted) is 400. The move is a compare-and-set on
  executor, status and `updatedAt` inside one transaction with the event and the notification: when the check was
  changed in the meantime (a stale `expectedUpdatedAt` or a lost race) the answer is 409 and nothing moves.
  The same transaction writes a `ChecklistInstanceEvent` `transferred` (metadata `fromUserId`, `toUserId`, `note`),
  a `checklist_instance_transferred` notification for the new executor (data `{ instanceId }` only, link
  `/learn/checklists?open=<instanceId>`) and an outbox event `checklists.instance-transfer-notify`; the mail is
  rechecked at delivery (the check must still be open and with that recipient) and is a generic text in the
  recipient language, never a name, the note or the sheet title. Audit action `checklist_instance.transferred`
  with ids and `hasNote` only.
- `GET /checklist-instances/:instanceId/transfers` returns the hand-overs oldest first:
  `[{ id, at, note, from: { id, firstName, lastName } | null, to: ... | null }]`; the access rule is that of the
  events of the check (a learner only for their own check, a manager inside the team). The report of a filled
  check (PR 478) shows the same list.
- `GET /checklist-instances/transferred-from-me` returns the open checks the caller handed away,
  `[{ id, checklistId, title, status, transferredAt, toUser }]`, newest first, at most 100, each check once; the
  employee sees them as read-only "Handed over" rows, they cannot open or edit them.

**PR 478: the filled-in sheet of a self-filled check as a report with a PDF; it is the session report object
(PR 370) without a session and an observer, built by the same `buildSessionReport` and rendered by the same PDF
renderer, so scores, percentages and colours have one set of rules.
- `GET /checklist-instances/:id/report` answers the report: `sessionId: null`, `header.observer: null`, no
  planned period, `location` off, `feedback` null and `transfers: [{ id, at, note, from, to }]` (the hand-over
  history of PR 477, names only). Before the check is `completed` (assigned, in progress, submitted, expired) the
  report holds the answers, comments and photos but `summary: null` and no points, percentage, verdict or colour
  (the rule of PR 406а); after completion it is the session report. The executor sees points only when the sheet
  shows them to the employee (`showPointsToLearner`, not for a sheet without points); `admin`, `manager`,
  `instructor` and an observer see them in their area. A session instance is 400 (use the session report), a guest
  pass is 400, another organization or a deleted check is 404.
- `GET /checklist-instances/:id/report.pdf` is the same report as a PDF attachment (`Cache-Control: private,
  no-store`, file `checklist-<id>.pdf`), in the interface language of the downloader, with the photo, size and time
  limits of the session PDF (413 over 25 MB, 504 over 30 s). Audit action `checklist_instance.report_pdf_downloaded`
  with locale, bytes and photo counts only.
- The web "Preview" button opens the report with "Download PDF" and "Print" (`window.print`).
Answering a criterion refreshes the list in the background (`useAsyncData().refresh`): the screen is not replaced
by the loading state, so it neither blinks nor jumps to the start of the sheet.

Who may edit a checklist (PR 362в)** (same create/update routes): `allowEditByAll` (boolean; `false` by
default for a new checklist, `true` for every checklist that existed before). When it is `false`, only the
creator and an `admin` may `PATCH`/`DELETE` the checklist, upload or remove its cover, and create, change or
delete its criteria and groups; anyone else with `checklistsCreate` gets 403. Reading, assigning and
copying (the copy belongs to the copier and keeps the flag) stay open. Only the creator or an admin may
send `allowEditByAll` in an update.

**Strictness settings (PR 330)** (same checklist create/update routes): `allowFinishIncomplete`
(boolean, default `false`) -- when the instance's snapshot has it, `POST /checklist-sessions/:id/transition`
with `complete` first records every criterion that still has no answer as `answerState='skipped'`
(the same persisted row auto-skip writes, so scoring v1 leaves it out of numerator and denominator)
and recomputes the instance; the server never rejects a completion for unanswered criteria on any
checklist -- the strict behaviour is the client keeping Complete disabled. `forbidGalleryPhotos`
(boolean, default `false`) is a **client-side policy only**: the photo input uses the camera
(`capture`) and the server neither verifies nor enforces where a photo came from. Both are frozen
into `templateSnapshot` at assignment (an older snapshot reads as `false`, and the API response
takes them from the snapshot, never the live checklist), so editing a checklist affects only
sessions assigned afterwards.

**Item groups** (`GET/POST /checklists/:checklistId/groups`, `PATCH /checklist-item-groups/:id`,
`POST /checklist-item-groups/:id/copy`, `DELETE /checklist-item-groups/:id?items=delete|keep`,
`PUT /checklists/:checklistId/layout`): named, ordered `ChecklistItemGroup` rows a `ChecklistItem`
can optionally belong to via `groupId` (also added to `POST /checklists/:checklistId/items` and
`PATCH /checklist-items/:id`); assigning an item to a group belonging to a *different* checklist is
rejected (404). Copy duplicates the group and every one of its (non-deleted) items in one
transaction, appended at the end of the same checklist's ordering -- the copy is fully independent
of the original from that point on. All routes need `checklistsCreate` and edit rights on the
checklist (`assertCanEdit`).

PR 402 delete: the group row is removed (groups have no `deletedAt`; sessions hold their own
snapshot, so started and finished sessions do not change). `items=delete` (default in the UI) soft
deletes the group's criteria, `items=keep` leaves them without a group (`groupId` is a `SetNull`
foreign key). Response `{ deletedItems, keptItems }`; audit action `checklist.group_deleted`.
Another organization's group is 404.

PR 402 layout: `PUT /checklists/:checklistId/layout` with `{ groups: [{ id, itemIds[] }],
ungroupedItemIds[] }` stores a whole drag-and-drop result in one transaction: group `order` = index,
criterion `order` counts across the groups in order and then the ungrouped ones, each criterion gets
its new `groupId`. Duplicate ids or ids of another checklist/organization are 400; a set that does
not equal the checklist's live groups and criteria (somebody changed it meanwhile) is 409 and
nothing is written. Response `{ groups, items }`.

**Templates** (`GET /checklist-templates?locale=`, `POST /checklists/from-template` with
`{ templateKey, locale }`; both `checklistsCreate`): a small set of built-in starter sheets kept in
code. `locale` is `ru`, `en`, `kk` or `zh`; anything else gets English. Creation is one transaction
that yields an independent draft (settings, groups, criteria; context fields get fresh ids) and
audit event `checklist.created_from_template`; an unknown `templateKey` is 404.

**Organization templates and deleted results (PR 367).** `checklist_templates` rows are frozen copies
of a checklist (settings, groups, criteria in `payload`) saved by an administrator:
`POST /checklist-org-templates { sourceChecklistId, title?, description? }` (admin, at most 100 per
organization), `PATCH /checklist-org-templates/:id { title?, description? }` (admin),
`DELETE /checklist-org-templates/:id` (admin, soft), `GET /checklist-org-templates` and
`POST /checklists/from-org-template { templateId }` (`checklistsCreate`; the draft is built in one
transaction, a scale deleted since is dropped from the criterion). Audit: `checklist_template.created`,
`.updated`, `.deleted`, `checklist.created_from_org_template`. Another tenant's id is 404.
`DELETE /checklist-instances/:id/result { reason }` (admin; reason 3-500 characters) soft-deletes a
`completed` instance and its session with the same `deletedAt`, stores `resultDeleteReason` and
`resultDeletedBy`, and audits `checklist_result.deleted`; every read, report, export and analytics
query already filters `deletedAt: null`. A non-completed result is 409, an unknown or foreign id 404.
`GET /checklist-instances/deleted-results` lists them (reason, `restorableUntil`);
`POST /checklist-instances/:id/result/restore` (admin) restores within 30 days (409 after) and audits
`checklist_result.restored`. A session cancelled the ordinary way has no `resultDeleteReason` and is
never restorable here.

Snapshot integration: `contextFields`/`defaultLocationCapturePolicy`/`preSessionVisibility` are
resolved into `ChecklistInstance.templateSnapshot` at assignment time exactly like `scaleLevels`
(PR 293's pattern) -- a later edit to the live checklist can never retroactively change what an
already-assigned instance's snapshot says. `CHECKLIST_SNAPSHOT_VERSION` is **not** bumped: these
are added as strictly optional fields on the runtime type, so a pre-PR-296 snapshot (which never
had them) still parses as valid. PR 347 additionally freezes `itemGroups: [{id, checklistId,
title, order}]` and each item's `groupId` for the conduct overview. Both single and bulk
assignment capture this metadata; session creation/repeat use the same assignment path. Renaming,
reordering or deleting live groups does not change an existing assignment's group labels/order
or membership. These fields are optional additions to snapshot version 1, without a migration or
rewrite of stored snapshots. A stored snapshot without group metadata returns `itemGroups: []`
and renders its criteria under “Other criteria”; the reader never fills historical groups from
today's live checklist. A null pre-snapshot assignment retains its existing live-template fallback.
Grouping does not change scoring or completion validation.

## Local observation-sheet preview (PR 374)

The builder's existing Preview action opens a full-screen native modal from the current local
sheet settings. It renders sample employee/department labels, ordered general-information inputs,
numbered groups and criteria, named scale radios (points alongside the label), photo controls and
optional structured feedback. General-information fields, criterion headings and feedback inputs
are shared with the observer conduct screen; this does not create a session or a new route.

Opening, answering, attaching a photo, resetting and closing the preview issue **no API requests**.
Photo validation runs locally with the existing MIME/size limits; the selected file stays in the
browser and is never uploaded. Reset and close discard every simulated answer, file selection,
context value and feedback field. Escape closes the preview, Tab stays within it, and focus returns
to the Preview action. A sheet without criteria cannot be previewed.

The weighted `computePreviewResult` calculation retains its existing default semantics. The page
opts into answered-only percentages: an explicit No is an answered zero, permitted skips are
excluded, and remaining unanswered criteria keep the result incomplete. Required photo evidence,
required context and enabled required feedback also keep the preview incomplete until supplied.
The preview is a simulation; persisted session scoring, lifecycle, scope and RBAC are unchanged.

## Observer conduct screen and structured feedback (PR 297)

Frontend: mobile-first "Observer conducts a session" screen, reached from a new "Conduct" tab
inside the existing `InstructorChecklistReviewsPage` (`/instructor/checklists`) -- no new page,
route, or role, matching PR 296's precedent of extending an existing screen rather than adding a
new one. `ChecklistSessionsToConduct` lists the observer's own sessions (`GET
/checklist-sessions`, unfiltered -- `sessionScope()` already restricts a plain instructor to
`{ observerId: user.id }`, so no extra query param is needed to get "my sessions"). Selecting one
opens `ChecklistSessionConduct`, which drives the session lifecycle
(`start`/`pause`/`resume`/`complete`) and every criterion's result/skip/photo through the existing
PR 289/290 endpoints; completion is client-blocked (Complete disabled) until every required
criterion is answered, mirroring `getRequiredChecklistProgress`'s existing learner-side logic. A
409 on any mutating call (stale `version`) surfaces as a dedicated "reload and retry" state, never
a silent overwrite or a generic error toast. Geolocation is captured client-side once per session
(`navigator.geolocation.getCurrentPosition`, never `watchPosition`) at `start` and at `complete`,
best-effort (a 409 from an already-existing capture point, or a browser permission denial, is
swallowed/recorded respectively -- it never blocks the lifecycle transition it rides along with).

**Structured feedback** (`PATCH /checklist-sessions/:id/feedback`, `checklistSessionsRunOwn` role
policy, same `sessionScope()` access check as every other session sub-resource): three new nullable
`ChecklistSession` columns -- `strengths`, `developmentAreas`, `nextSteps` -- session-level (not
per-criterion) free text the observer records during or after the session, matching the prototype's
"structured feedback" step. Every field is optional and independently settable (a `PATCH` with only
one field leaves the others untouched) so the UI can save partial progress without a separate
autosave/draft mechanism. Allowed for `in_progress`, `paused`, and `completed` (feedback commonly
gets finished right after the session ends); rejected only for `scheduled` (nothing to give
feedback on yet) and `cancelled` (400). Same
optimistic-concurrency contract as every other session mutation: the caller's current `version` is
required and a mismatch is a 409. Every successful save appends a `feedback_updated`
`ChecklistSessionEvent` (new event type) -- the *content* of the feedback is not duplicated into the
event's metadata (it lives only on the session row), matching how `rescheduled`/`location_override`
already carry only the parts of a change that aren't already on the row.

**Session context** (`PATCH /checklist-sessions/:id/context`, `checklistSessionsRunOwn`) accepts
`{ values: { [fieldId]: string }, version }` while a session is `in_progress` or `paused`. The
server rejects unknown field ids, values longer than 4000 characters, and non-ISO (`YYYY-MM-DD`)
values for `date` fields; stale versions return 409 under the same optimistic-concurrency contract
as feedback. Starting the session copies the assignment snapshot's ordered field definitions to
`ChecklistSession.contextFieldsSnapshot`, while answers are stored separately in
`ChecklistSession.contextValues`. Reports therefore retain the original labels/types even after a
checklist is edited. `complete` returns 400 if any snapshotted required field is blank. Context
values follow the same learner visibility rule as score/feedback: `after_completion` masks them
until completion, while `live` exposes them immediately.

## Employee training-session view and feedbackVisibility enforcement (PR 298)

Frontend: "Мои обучающие сессии" (My training sessions), a new additive section appended inside
the existing `/learn/checklists` (`LearnerChecklistsPage`) -- no new route/nav-item. Reuses `GET
/checklist-sessions` unfiltered (`sessionScope()` already restricts a plain learner to `{ instance:
{ userId: user.id } }`) with three client-side tabs (scheduled / in_progress+paused / completed+
cancelled) and a detail view that additionally fetches the instance via the existing `GET
/checklist-instances/:id` for a read-only per-criterion comment list.

**Current visibility (PR 298, extended by PR 426)**: a plain employee never receives a result before
`ChecklistInstance.status=completed`, including when `feedbackVisibility=live`: `percentage`,
`passed` and `scored` are null and `result.visible=false`. `feedbackVisible` follows the separate
feedback policy: `live` permits structured feedback while the result is still hidden;
`after_completion` masks feedback answers, context values and the three legacy feedback fields until
completion. Admin/manager/instructor/mentor and the assigned observer retain their authorized view.
Completed employee results use the frozen `showPointsToLearner` setting below. There is no new role
policy: masking happens after the existing ownership/observer/team checks.

## Manager checklist analytics (PR 299)

`GET /checklists/manager-analytics` (`checklistManagerAnalyticsRead`: `admin`/`manager`) powers the
new `/manager/checklists` dashboard -- the workstream's single new nav item. Required `from`/`to`
(ISO datetimes), optional `checklistId`/`departmentId`. Scope is
`ChecklistReviewAccessService.participantLearnerScope()` (the same unified
`OrganizationAccessScopeService.user()` filter used by the review queue and session scoping
elsewhere in this module, not a bare Group-only filter) -- `{}` for admin, tenant-wide.

PR 334 extends the response without widening the scope: `departmentOptions[]` (the departments of the
employees already in scope -- a manager never gets the org-structure list, so no admin-level access
is implied), `departments[]` (per-department roll-up of the whole zone, independent of the
`departmentId` filter) and `employees[].departmentId`/`email`. `departmentId` filters rows in memory over
the scoped employees, so a department outside the zone returns an honest empty result. Soft-deleted
sessions (`deletedAt`) are excluded. Search, sort and the «no completed sessions» toggle are
client-side over the scoped employee rows (URL params `q`, `sort`/`dir`, `noCompletion`).

PR 380: results an employee finished on their own (free access, or assigned without an observation
session: `ChecklistInstance` with `status = completed`, no session, not soft-deleted, `completedAt` in the
period) are counted next to sessions in the distribution, trend, per-employee, per-department and
per-manager averages and in `completedCount`. They do not raise `sessionsCount` or `summary.totalSessions`;
`summary.selfCompletedCount` reports how many there are. Scope, filters and permissions are unchanged
(`checklist-manager-analytics.database.spec.ts`).

PR 356 adds `managers[]` (`managerId`, `name`, `employeesCount`, `completedCount`,
`averagePercentage`) and `managerOptions[]` (`id`, `name`). Owner clarification 2026-10-28
(DEC-CHKS-005): use both the primary DIRECT and primary FUNCTIONAL manager of the employee's
current primary department. Both `DepartmentMembership` and `DepartmentManager` must have
`isPrimary=true` and `effectiveTo IS NULL`; ended records, secondary memberships, other groups,
reporting lines and inherited managers do not supply reporting associations. Deleted manager
users are excluded. The employee is counted once per distinct manager user; the same user holding
both types creates one association. An employee with two different managers appears in both rows,
while overall employee/KPI totals remain unique. Replacing the current primary membership or
manager record reassigns the selected period's sessions to the new current associations.

The manager table respects `departmentId` and `managerId` (UUID or `unassigned`). A manager filter
selects employees linked to that manager and only that manager's row. With no current primary
manager of either type, the employee belongs to the null-ID/null-name bucket, localized as
«Без руководителя» in the UI/export. No scored completed results produce a null average (dash in
UI, empty export cell); it never invents a zero. `completedCount` counts actual completed sessions,
including unscored or pending-review ones; the average includes only completed sessions whose
instance is completed and scored. Deleted sessions/instances and sessions outside the selected
scheduled period/checklist are excluded. All associations/options are derived only from employees
already allowed by `participantLearnerScope()`, even when a named manager is outside that zone.
A foreign/out-of-scope manager filter returns empty data without looking up their name.
Department options stay zone-scoped; department roll-ups retain their existing independence from
the department filter and also respect the manager filter. Employee-only search/performance/view
filters do not change the manager table.

The dashboard's manager filter is stored in the URL. Administrators open the same report at
`/admin/checklists/analytics` from the sessions page; managers use `/manager/checklists`, under
their existing authorization and layout. `GET /checklists/manager-analytics/export?table=managers`
returns the exact manager table for its domain filters in the existing `{filename,csv,rows,rowCount}`
contract; `table=employees` (default) preserves the existing employee export. Both CSV and Excel
buttons use the scoped server rows, localized headers and the same 5000-row cap. Export audit
kind is `manager_managers`, with filters/format/row count, never raw rows.

PR 459 adds the read-only analytics over several sheets for the "Analytics" tab, separate from `GET /checklists/manager-analytics`
(which and its pages are unchanged). `GET /checklists/analytics/sheets?from&to` (`checklistManagerAnalyticsRead`) lists the sheets the viewer
may pick with the number of sessions planned in the period; `GET /checklists/analytics/overview?from&to[&checklistIds=id,id][&departmentId][&managerId]` (PR 468: every metrics block also carries `guests: { completed, averagePercentage }`, passes through the public link or QR code; they are inside the totals and never inside a department or a manager) PR 518: the overview, item analytics and export also take `departmentIds` and `employeeIds` (comma separated lists); `GET /checklists/analytics/employees?search` returns up to 20 employees of the viewer's scope `[{ id, name }]`; `GET /checklists/analytics/filter-set` returns `{ user, organization }` (arrays of filter keys `period|sheets|department|employee|manager|userFields` or `null`); `PUT` with `{ filters, scope: user|organization }` saves one (an empty list resets), the organization default needs an administrator (403 otherwise). PR 519: the overview also returns `summary: { trend: [{ weekStart, planned, completed, averagePercentage }] (weeks starting Monday, newest 26), departments: [{ id, name, planned, completed, completionPercentage, averagePercentage }] (primary department of the employee, up to 8, best first), weak: [{ id, checklistId, text, answered, percentage }] (up to 5 criteria with at least three scored answers, lowest first) }`, counted from the same sessions as the totals. The web page shows one checklist on its own address `…/sheet-analytics/:checklistId` (admin, instructor, mentor; manager `…/checklists/sheets/:checklistId`) with the same filters in the query. PR 520: the overview also takes `tzOffset` (minutes east of UTC, -840..840) and `summary` additionally carries `results: { good, mid, bad }` (finished scored results: good from 80 %, with remarks from 60 %, bad below), `heat: number[7][12]` (finished results by weekday, Monday first, and two-hour block of the day in the viewer's time), `people: [{ id, name, sessions, averagePercentage }]` (up to 5 employees by average score, guests of the public link left out) and `previous: { completed, completionPercentage, averagePercentage, overdue } | null` (the same period just before, for the change on the key figures). `GET /checklists/analytics/dashboard-layout` returns `{ user, organization }` (each `{ version: 2, current, dashboards: [{ id, name, widgets: [{ id: kpi|levels|donut|trend|depts|weak|heat|people, size: S|M|L, options? }] }] }` or `null`; an empty name is the default dashboard; `options` is what the person picked for the card, e.g. `{ metric: 'completion' }` or `{ figures: ['completion','queue'] }`); `PUT` with `{ dashboards, current, scope: user|organization }` saves one set (up to 10 dashboards; `dashboards: null` resets, an empty widget list is an empty dashboard), the organization default needs an administrator (403 otherwise). Stored per user in `checklist_analytics_dashboard_layouts` (`owner_key` is the user id or `organization`); a first-version row (`{ version: 1, widgets }`) reads as one default dashboard, and unknown or repeated widgets or dashboards in a stored row are dropped when it is read. `summary.weak` now holds up to 10 and `summary.people` up to 50 rows; the card shows the number its option asks for. `GET /checklists/analytics/sessions` takes the overview filters plus `result=good|mid|bad` or `weekday=0..6&block=0..11` (a two-hour block, in the viewer's time through `tzOffset`) and returns `{ total, items: [{ sessionId|null, checklistId, checklistTitle, employee, department, percentage|null, band|null, at }], truncated, period }` (the newest 100 finished results behind a pie sector or a heat map cell, same sheets and employee scope as the overview; `sessionId` is null for a result finished without a session). PR 521: `GET /checklists/analytics/places` takes the overview filters and returns `{ total, withoutPlace, items: [{ sessionId, checklistId, checklistTitle, employee, percentage|null, band|null, at, latitude, longitude, accuracyMeters|null, point: start|end }], truncated, period }`: the finished sessions of the period that have a captured geolocation (the end point wins over the start point; denied or unavailable captures are not points), same sheets and employee scope as the overview, newest 1000; `withoutPlace` counts the finished sessions in that scope with no usable point. The dashboard widget id `map` ("Check map", option `view: points|density`) is in the library but not in the built-in dashboard. The page draws OpenStreetMap tiles itself (no map library): the page policy already allows `img-src https:`, so `infra/nginx/security-headers.conf` is unchanged; the tile server sees which area is open, never the coordinates of the checks, and no tile is requested while the card is off.
returns, in total and per sheet: `plan` (planned = sessions scheduled in the period except cancelled, completed, inProgress, notStarted, overdue,
remaining), `completionPercentage`, `selfCompleted` (results finished without a session), `averagePercentage` (finished scored results),
`criteria` (total, answered, skipped, remaining, zeroPoints), `scales` (answers by level of each scale as frozen in the session snapshot:
`yes_no` with `labelKey` yes/no, a criterion scale, or the sheet scale; no fixed "No" metric) and `queue` (every session not started, whatever its
date, with the age in days of the oldest). Access: an administrator gets every sheet; other roles get the sheets they created or observe, and the
sheets the list shows them (no folder, or a folder opened to staff); a requested sheet outside that set is dropped, never reported. Employees are
limited by `participantLearnerScope()` (a manager sees the own team). At most 5000 sessions and 5000 free results are read per call; `truncated`
tells when the cap was hit. The employee table and `GET /checklists/manager-analytics` keep their behaviour.

PR 464 adds the settings of the public (link/QR) entry to a free sheet; the guest operations themselves come in PR 465. `GET /checklists/:id/public-access` returns
`{ checklistId, access: off|registered|everyone, guestNameRequired, guestPhotosAllowed, eligible, hasLink, changedAt, changedBy, token }`; `token` and `changedBy`
are filled only for an administrator. `PATCH /checklists/:id/public-access` takes `{ access?, guestNameRequired?, guestPhotosAllowed?, expectedChangedAt? }` (at least one
of the three settings, strict); `POST /checklists/:id/public-access/reissue` issues a new token and the old link stops working at once. Errors: 400 enabling a sheet that
is not published and free, 403 not an administrator, 404 sheet missing, 409 `expectedChangedAt` differs from the stored stamp (checked in the write condition). The token has
192 bits, is unique, is kept while the entry is off, and is never written to the audit log (`checklist.public_access.updated` / `.reissued` carry settings only). A sheet that
stops being published or free (status change, bulk action, folder deletion) gets `publicAccess = off` automatically. A guest pass belongs to one service user of the organization
(no sign-in, no memberships; created in PR 465) and `ChecklistInstance.guestName` holds the typed name.

PR 465 adds the guest side of the link, `/api/v1/public/checklists/:token/...` (no session; `@PublicAccess()`). The token names the one sheet, a pass key in the
`X-Guest-Pass` header names the one pass. A wrong, malformed, switched-off, reissued, unpublished, non-free or deleted link answers one 404 for every reason.
`GET /:token` returns `{ title, description, criteriaCount, photoRequiredCount, guestNameRequired, guestPhotosAllowed, audience }` (PR 467 added `photoRequiredCount`: a sheet with required photos cannot be finished while guest photos are off); `GET /:token/captcha` returns `{ challenge, svg, expiresAt }`
(own code-captcha: 5 characters drawn as SVG, HMAC-signed challenge, 5 minutes, single use per process); `POST /:token/start` takes `{ guestName?, captchaChallenge, captchaCode }`
and returns `{ instanceId, passKey, instance }` (400 with detail code `CAPTCHA_INVALID` / `CAPTCHA_EXPIRED`, 400 for a missing or over-long name, 429 `DAILY_LIMIT` when the sheet already
started `dailyLimit` guest passes in 24 hours, default 200, set with `PATCH .../public-access { dailyLimit }`). Pass operations: `GET /:token/passes/:id`,
`PATCH .../items/:itemId`, `DELETE .../items/:itemId/answer`, `POST .../items/:itemId/skip`, `POST .../items/:itemId/photo` (403 unless `guestPhotosAllowed`), and
`POST .../finish` (`{ captchaChallenge, captchaCode }`, a fresh code). They reuse the employee operations, so scoring, snapshot and required-criteria rules are the same, and answer
the instance without `organizationId`, `userId`, `assignedBy` and reviewer fields. `registered` audience: open, captcha and start answer 401 with detail `returnTo = /c/:token`;
a signed-in employee uses `POST /:token/start-signed-in` (roles of `checklistsStartFree`, same organization only) which starts the ordinary free pass under their own account.
The pass key is `HMAC(instanceId | token)`: reissuing the link or switching the entry off stops every guest pass at once, and open guest passes get a `guest_link_disabled` event.
Per-address limits (in `api-hardening`, keyed by route pattern, never by the token): open and captcha 120, start 20, finish 20, recording a voice comment 40 (PR 509), other pass saves 1200 per 15 minutes; 429 carries
`Retry-After` and detail `retryAfterSeconds` (the whole window, an upper bound); an unreachable shared store answers 503 (fail closed). A guest pass belongs to one archived service user
`guest@guest.invalid` per organization (cannot sign in, not in user lists); parallel passes of one sheet by that user are allowed only on this path. Audit: `checklist.public_access.limit_reached`
once per sheet and day, without the token.

PR 460 adds the cut of one sheet: `GET /checklists/:id/analytics/items?by=criteria|groups|feedback|notes&from&to[&departmentId][&managerId][&observerId][&page][&itemId]`
(`checklistManagerAnalyticsRead`), JSON `{ by, instances, period, truncated, ... }` read from the snapshots frozen with the sessions, so later sheet edits
never change history and a criterion removed from the sheet keeps its frozen text. `criteria`: per criterion `total`, `answered`, `skipped`,
`remaining`, `completionPercentage`, `averagePercentage` (score over the maximum of its scale or points; null for a sheet without points),
`withNote`, `noteShare`, `scoreSum` and `scoreMax` (raw sums behind the average, PR 462, so a client can total any picked set of criteria exactly), `scales` (answers by level of the criterion's own scale; yes/no only as `labelKey`). `itemId` (PR 462) limits the `notes` list to one criterion; the per-criterion counts stay whole. `groups`: the same per group
(`id` null = criteria without a group) with `criteriaCount`. `feedback`: per field of the frozen layout `sessions`, `filled`, `notFilled` and, for
a choice field, `options[{ id, name, count }]` (text is not analysed). `notes`: per-criterion counts plus `notes { total, page, pageSize: 20, items[{ sessionId,
itemId, itemText, comment, reviewComment, at, employee, observer }] }` newest first. Same filters, employee scope and access rule as PR 459; a sheet
the viewer may not open answers 404; `observerId` leaves out results finished without a session. At most 5000 sessions and 5000 free results per call
(`truncated`).

PR 463 adds the export of the Analytics tab: `GET /checklists/analytics/export?view=sheets|criteria|groups|feedback|notes&from&to[&checklistIds][&checklistId][&departmentId][&managerId][&pick][&q][&sort=order|completion|average][&itemId][&format=csv|xlsx]`
(`checklistManagerAnalyticsRead`; `checklistId` is required for every view except `sheets`). It repeats the current view of the screen through the same
read operations (so the access rule and the employee scope are the screen's own) and answers `{ filename, csv, rows, rowCount }` like the other report exports;
`rows` start with the header row of the viewer's language, end with a total row and a level block where the view has scales, and `rowCount` counts data rows
only (limit 5000, otherwise 400). `pick` keeps the ticked criteria or groups (`__none__` is the group-less row), `q` and `sort` match the table of the screen,
`itemId` limits the notes to one criterion, the notes are exported whole. The export writes one `checklist_report.exported` audit entry (kind
`analytics_<view>`, format, row count, filter ids; no names, answers or notes).

PR 336 adds two CSV exports, both JSON `{ filename, csv, rows, rowCount }` (the same rows as CSV and as typed cells for the
browser-built .xlsx; optional `format=csv|xlsx` only labels the audit entry) so the existing
authenticated client downloads them without a second transport: `GET /checklists/manager-analytics/export`
(`checklistManagerAnalyticsRead`; the analytics filters plus the table view `q`, `noCompletion`,
`performance=low|high`, `sort`, `dir`) and `GET /checklist-sessions/export` (`checklistSessionsManage`: `admin`/`manager`;
the `GET /checklist-sessions` filters without paging). Both reuse the caller's own scope
(`participantLearnerScope()` / `sessionScope()`), so the file equals what the screen shows. Columns
are only those of the tables (no e-mail, feedback text or geolocation), headers follow the user's
locale (ru/en/kk/zh, English fallback). Cells that start with `=`, `+`, `-`, `@`, TAB or CR get a
leading apostrophe (CSV/formula injection). More than 5000 rows is rejected with 400 instead of a
silent truncation. Every export writes `AuditLog` `checklist_report.exported` with the kind, filters
and row count (never the rows).

Aggregation is employee-first over `ChecklistSession` (the workplace-training overlay), not every
async `ChecklistInstance`: every employee in scope appears in `employees[]` even with zero sessions
in the period, so a manager can see who has completed nothing (`summary.noCompletionCount`). Low/mid/
high buckets (`distribution[]`, `summary.lowCount`/`highCount`) use the tenant's
`ChecklistWorkplaceSettings.highPerformanceThreshold`/`lowThreshold` -- `lowThreshold` is nullable by
design (DEC-CHKS-001 defers a concrete value), so when unset the low/mid split falls back to the
instance's own `passed` flag instead of inventing a percentage cutoff. `trend[]` is a deterministic
day-bucketed average-percentage time series from the current period's completed+scored sessions.
PR 350: each employee row also carries `performance` (`low`/`mid`/`high`/`null`), the band of the
rounded average against the same thresholds (`>= highPerformanceThreshold` is high, `< lowThreshold` is
low, `null` without a completed scored session; with `lowThreshold` unset nobody is `low`). The dashboard
filter and the export `performance` parameter use this one value, so the file equals the screen.
Each employee row's own `trend` (`up`/`down`/`flat`/`null`) compares their average in the requested
period against an equal-length immediately-preceding period. Only `completed` + `scored` sessions
feed percentage-based stats; `sessionsCount`/`totalSessions` count every session in the period
regardless of status.

## Admin session report and auditable score recalculation (PR 300)

Frontend: `/admin/checklists/sessions/:id` (`AdminChecklistSessionReportPage`) -- a nested drill-down
from the existing `/admin/checklists/sessions` list (a new "Report" link per row), not a new nav item.
Tabs: Summary/Participants/Criteria/Files/History, reusing `GET /checklist-sessions/:id` (Summary/
Participants), `GET /checklist-instances/:id` (Criteria, plus photo evidence via the existing
`ChecklistReviewPhotoEvidence`), `GET /checklist-sessions/:id/location` (Files), and `GET
/checklist-sessions/:id/events` (History). A browser "Print" button (`window.print()`) is the extent
of the "print-friendly report" requirement -- no server-side PDF/export exists or was requested.

**Recalculate** (`POST /checklist-sessions/:id/recalculate`, `checklistScoreRecalculate`: admin-only,
required non-empty `reason`): `ChecklistsService.computeInstanceScore()` re-derives the score purely
from persisted `ChecklistItemResult` rows plus the instance's immutable `templateSnapshot` -- it never
re-runs status transitions or auto-skip persistence (unlike the existing `recomputeInstance()` used by
the submit/review/skip mutation paths), so a recalculation can only correct the score, never silently
change what "completed" means for that session. `ChecklistSessionService.recalculateScore()` wraps the
read (via `computeInstanceScore`'s transaction-client parameter) and the write in one
`runSerializableWithRetry` transaction, so a concurrent item-result submission can't race the
recalculation into a stale write. Every recalculation writes a `ChecklistScoreRevision` row
(previous/new percentage and passed, reason, actor) -- even when the recomputed score matches the
stored one, since "an admin explicitly re-checked this score" is itself worth auditing -- plus a
`score_recalculated` `ChecklistSessionEvent` and an `AuditLogService` entry. `GET
/checklist-sessions/:id/score-revisions` (`checklistSessionsRead`, same object scope as every other
session read) lists the full revision history for the session's underlying instance.

PR 335 adds optional `formula: 'snapshot' | 'criteria'` to the same endpoint; omission keeps
`snapshot` for backwards compatibility. `snapshot` uses the assignment-time scoring mode,
points, weights and pass threshold. `criteria` computes `round(marked / total * 100)` with unit
weight for each frozen criterion: `checked=true` for checkbox modes or any selected scale level
(including a zero-point level) for scale mode. Rejected answers never count as marked. Explicitly
skipped criteria are excluded from numerator and denominator; missing answers remain in the
denominator. An empty/all-skipped denominator yields `scored=false`, never a misleading 0% grade.
The stored `totalScore`/`maxScore` use counts in criteria mode and points in snapshot mode.
Both formulas retain the existing completed-only pass rule and immutable snapshot threshold.
This is a formula for this explicit revision, not a change to normal submit/review/skip scoring.

`ChecklistScoreRevision.formula` records the actual formula as an enum; existing rows receive
`snapshot` through an additive migration, because that was the only prior behavior. Revisions
remain append-only, including their persisted `newScored` fact; later recalculations update only
the instance's current score and append another revision. The session event and AuditLog metadata
also record the formula. A repeated idempotency key returns its original formula and outcome,
even after another recalculation or if a retry supplies a different formula. A new calculation
needs a new key. Historical idempotency JSON without formula/scored recovers those facts from
its own revision, never from today's mutable instance score.

The admin dialog defaults to checklist settings, offers the two formulas and requires a reason.
It stays open after success to display the server's before/after and actual formula; both history
views show the formula per revision and distinguish an unscored result. An unchanged request
retried after a transport/API error reuses its key; a changed reason/formula or a newly opened
dialog starts a new operation. Browser tests exercise mobile layout, axe and the lost-response
retry; report fixtures also have controlled visual baselines.

## Checklist session concurrency and idempotency (PR 301)

Every ChecklistSession mutation the ADR already required version/status optimistic concurrency for
(`update`, `start`/`pause`/`resume`/`complete`/`cancel`, `submitFeedback`) was already conditional on
`(status, version)` and already ran inside `runSerializableWithRetry` (Serializable isolation, bounded
retry on Postgres serialization failure P2034, `MAX_SERIALIZATION_RETRIES = 5`) -- that part of the
plan's PR 301 scope predates this PR (PR 289/291/297/300). What this PR adds is the remaining,
genuinely missing half: **idempotency for `create`/`complete`/`recalculate`**, so a network retry of
the exact same request never produces a duplicate mutation, distinct from (and complementary to) the
version-based conflict detection that already protects against a *different* concurrent request.

- **New `ChecklistIdempotencyKey` table** (`checklist_idempotency_keys`): `(organizationId, scope, key)`
  unique, `responseBody` JSONB. `scope` namespaces the key per endpoint (`session.create`,
  `session.transition:<action>`, `session.recalculate`) so the same client-chosen key string can never
  collide across unrelated operations.
- **`idempotencyKey`** is an optional field (`z.string().trim().min(1).max(200).optional()`) on the
  request bodies of `POST /checklist-sessions`, `POST /checklist-sessions/:id/{start,pause,resume,
  complete,cancel}`, and `POST /checklist-sessions/:id/recalculate`. Never required -- omitting it just
  means no replay protection beyond the DB-level guards that already existed (the instance-scoped
  unique constraint on `ChecklistSession.instanceId`, and the version/status conditional update).
- **Ordering is the actual mechanism**: inside the same Serializable transaction as the mutation, the
  idempotency-key table is checked *before* any version/status logic runs. A hit replays the stored
  response immediately -- this is what lets a genuine retry of "my own complete request" (same key,
  same now-stale `expectedVersion`) succeed with the original response instead of a 409, while a truly
  conflicting concurrent request (different key, or none) still gets the existing
  `STALE_WRITE_MESSAGE` 409. A miss falls through to the existing mutation logic and stores the
  response under that key before the transaction commits.
- **`recalculate` has no version/status guard at all** (deliberately, per PR 300: every explicit
  re-check is recorded, no-op or not), so without an idempotency key a bare network retry would write
  a second, spurious `ChecklistScoreRevision`. On a cache hit, `recalculateScore()` skips both the
  revision write and the `AuditLogService` call -- a replayed retry didn't mutate anything the first
  call hadn't already audited.
- **Concurrent double-send, not just sequential retry**: because the check-then-write happens inside
  `runSerializableWithRetry`, two truly concurrent calls carrying the same key resolve to exactly one
  mutation -- the loser hits a Postgres serialization conflict (P2034), retries with a fresh read, and
  on that retry finds the winner's already-stored response. Verified against real Postgres in
  `checklist-session-idempotency.database.spec.ts`, including a `Promise.all` double-`create()` race.
- Reminders (`ChecklistSessionReminderWorker`) already had DB-level idempotency from PR 291 (a
  conditional `updateMany(... WHERE status = 'pending')` claim, independent of the job queue's own
  retry/backoff) -- no changes were needed there for this PR.

**Post-merge fixes** (Codex automated review on PR 307/797, addressed in follow-up PRs #797 and
#798 since #797 had already merged before the last of these landed):

- **Recalculate response was missing `scored`**: `POST .../recalculate`'s response (a bare
  `ChecklistScoreRevision`) has no `scored` field, so a client recalculating an all-skipped
  (not-scored) session couldn't tell `newPercentage: 0` (the real, computed placeholder for "not
  scored") apart from a genuine 0% score -- `AdminChecklistSessionReportPage` hardcoded `scored:
  true` on every recalculation, silently flipping a "Not scored (all skipped)" session to a
  misleading `0% ✗`. Fixed by returning the already-computed `scored` alongside the revision.
- **Idempotency-cache replay read the wrong `scored`, twice**: the first fix stashed `scored` in
  the `ChecklistIdempotencyKey.responseBody` JSON, with a fallback to `ChecklistInstance.scored`
  for replaying a cache row written before that field existed. That fallback was itself wrong --
  `ChecklistInstance.scored` is mutable (a later `submitItemResult()` changes it), so replaying an
  old cached response after the instance changed would report *today's* unrelated scored state,
  not what that specific recalculation actually produced. Fixed by adding a real column,
  `ChecklistScoreRevision.newScored` (immutable once written, unlike the instance's own `scored`),
  backfilled per-row from each revision's instance at migration time (not a blanket default, which
  would have wrongly marked every historical not-scored revision as scored) -- the idempotency
  fallback now re-reads this column by the cached revision's own `id` instead of the instance's
  current (mutable) `scored`, so a replay written *after* this migration is exact. A replay of a
  legacy cache row whose `newScored` came from the migration's backfill is only as accurate as that
  backfill: if the instance's `scored` had already changed between the original recalculation and
  the migration running, the backfilled value reflects the instance's state at migration time, not
  the original recalculation's outcome -- see `MIGRATION_BACKUP_POLICY.md`'s "Checklist
  score-revision scored-flag migration" for why that backfill is a best-effort historical
  approximation, not a guaranteed-exact reconstruction.

## Observer unavailable / reassignment (PR 302)

`ChecklistSession.observerUnavailableReason`/`observerUnavailableAt` is an orthogonal business
flag, not a lifecycle status -- it never gates `start`/`pause`/`resume`/`complete`/`cancel`, only
surfaces a "Заменить наблюдателя" (reassign observer) CTA. Reassignment itself is not a new
endpoint: it's the existing `PATCH /checklist-sessions/:id` with a new `observerId`
(`checklistSessionsManage`: admin/manager, already object-scoped via `sessionScope()`), which now
also clears the flag on the observer it changes away from.

- **`POST /checklist-sessions/:id/observer-unavailable`** (`checklistSessionsRunOwn`: all system roles,
  assigned observer only), body
  `{ reason: string (1-500 chars), version: number }`. Restricted to a still-`scheduled` session,
  same optimistic-concurrency contract (409 on stale `version`) as every other session mutation --
  reassignment is only meaningful pre-start (ADR: participants are frozen once a session starts),
  so there's nothing useful to flag once it has.
- Records a `ChecklistSessionEvent` (`observer_marked_unavailable`, metadata carries the reason)
  and creates an in-app `Notification` for every org admin (`type:
  "checklist_session_observer_unavailable"`, links to the admin session report). Managers are not
  individually targeted: computing "which managers have this learner in their effective team"
  would require a reverse walk over `ManagerGroup`/`DepartmentManager` that
  `OrganizationAccessScopeService` doesn't expose today for that direction -- an honest, scoped
  choice (admin can always reassign, regardless of team scope) rather than an unreliable one.
- Reassigning the observer (`PATCH .../checklist-sessions/:id` with `observerId`) clears
  `observerUnavailableReason`/`observerUnavailableAt` in the same conditional update that also
  writes the pre-existing `observer_reassigned` event -- a fresh observer is presumed available,
  and the CTA disappears the moment it's acted on. The full assignment history (unavailable flag,
  then reassignment) is preserved as an append-only `ChecklistSessionEvent` trail, not a silent
  overwrite.
- Frontend: the instructor's "Проведение" list (`ChecklistSessionsToConduct`) gets a "Can't
  conduct this" button on a still-`scheduled` session (replaced by a static note once reported);
  the admin sessions list (`AdminChecklistSessionsPage`) shows an "Unavailable" badge on the
  Observer column and a "Reassign observer" action that opens `ReassignObserverDialog` -- a
  single-step reuse of `WizardDialog` (no third modal implementation, per
  `ADR_CHECKLIST_SESSION_OVERLAY.md`'s UI-foundation rule) with the same debounced observer-search
  picklist as `ChecklistSessionWizard`'s participants step.

**Post-merge review fixes** (Codex automated review on PR 302, addressed in a follow-up PR since
302 had already merged):

- **Action-specific scope**: `POST .../observer-unavailable` now calls a new
  `ChecklistReviewAccessService.observerActionScope()` instead of the read-oriented
  `sessionScope()`. For a user holding both `manager` and `instructor` roles, `sessionScope()`
  legitimately returns a union (their team's sessions OR sessions they personally observe) --
  correct for visibility, but passing that same union into a *write* action let such a user report
  unavailability on a teammate's session they merely manage but never personally observe,
  triggering a false admin alert for the wrong person. `observerActionScope()` is always
  `{ observerId: user.id }` for non-admin callers, regardless of what other roles they hold.
- **No-op reassignment rejected**: `ChecklistSessionService.update()` now throws
  `BadRequestException` when `observerId` equals the session's current observer, instead of
  silently clearing a valid `observerUnavailableReason` and writing a no-op `observer_reassigned`
  event. `ReassignObserverDialog`'s picklist additionally excludes the current observer from its
  candidates (`excludeCurrentObserver()`) -- the actual UX fix; the backend check is defense in
  depth for direct API calls.
- **Dialog state reset on close**: `ChecklistSessionsToConduct`'s mark-unavailable dialog stays
  mounted between opens (only its `session` prop toggles null/a row), so its `reason`/`error`
  state is now reset via a `useEffect` keyed on `session?.id` -- without it, a stale reason from a
  cancelled report could resurface, already submittable, when the CTA was clicked for a different
  session next.
- **Admin notifications now actually visible**: `AdminPageLayout` rendered a static, non-interactive
  `🔔` span -- the real `NotificationBell` component (fetching unread count, listing notifications,
  mark-as-read) was mounted only in `LearnerPageLayout` under `/learn`, so admins (the primary
  recipients of `checklist_session_observer_unavailable`) never saw an in-app alert. `AdminPageLayout`
  now renders the same `NotificationBell` (imported from `learnerLayout.tsx`, not duplicated).
  Separately, `checklist_session_observer_unavailable` and its PR 291 siblings
  (`checklist_session_pre_start_reminder`, `checklist_session_incomplete_after_start_reminder`) had
  no `notifications.types.*` i18n entries at all in any locale, so `describeNotification()` fell
  back to the raw type string with an empty message -- all three now have title/message strings in
  every supported locale (`ru`/`en`/`kk`/`zh`).

## Timezone contract (PR 303)

`ChecklistSession` already stored a UTC instant (`scheduledAt`, `timestamptz`) plus an IANA
timezone (`timezone`, defaulting to `Asia/Almaty`), and reminder scheduling (`checklist-session-
reminders.ts`) already computed `scheduledFor` as pure millisecond-offset arithmetic against
`scheduledAt.getTime()` -- never a local-calendar calculation -- since PR 289/291. Neither needed
to change. What this PR fixes is a real, previously-unnoticed client bug: every screen that
rendered a session's `scheduledAt` (`AdminChecklistSessionsPage`, `AdminChecklistSessionReportPage`,
`ManagerChecklistsPage`, `LearnerChecklistSessions`, `ChecklistSessionsToConduct`) formatted it via
`Intl.DateTimeFormat`/`toLocaleString()` **without** an explicit `timeZone`, which silently defaults
to the *viewer's own browser timezone* -- two people in different timezones looking at the exact
same session would see two different wall-clock times, neither of which is necessarily what the
session's own declared `timezone` means.

- **Fix**: every such call site now passes `timeZone: session.timezone` to `formatDate()`
  (`Intl.DateTimeFormatOptions` already supports `timeZone`, no new helper needed). Audit-trail
  timestamps (`ChecklistSessionEvent.createdAt`, `ChecklistScoreRevision.createdAt`,
  `ChecklistLocationCapture.capturedAt`) are deliberately left rendering in the viewer's own
  timezone -- those answer "when did I see this happen," not "when is the session," so the
  viewer's local time is the correct frame for them.
- **Wizard**: the "Timezone: …" confirmation line (`ChecklistSessionWizard`, schedule step) now
  only renders when `scheduleMode === 'later'` -- "Start now" has no future instant for a timezone
  to disambiguate, so showing it there was noise, not information.
- **DST-safety, made explicit rather than assumed**: new unit tests
  (`checklist-session-reminders.spec.ts`) pin down that `upsertPreStartReminder`/
  `createIncompleteAfterStartReminder` subtract/add a fixed millisecond offset, never a
  timezone-aware calendar delta, across the 2026-03-08 US spring-forward transition (both a fresh
  schedule and a cross-DST reschedule). A new integration test in
  `checklist-session-reminders.database.spec.ts` confirms the same against real Postgres and the
  real worker: a session scheduled just after that transition still gets its reminder fired
  exactly 24 real hours earlier, not 24 (now-nonexistent) local wall-clock hours earlier.
- `formatDate.spec.ts` gained direct coverage of `timeZone`-aware formatting: the same UTC instant
  rendering as `10:00 AM` in `America/New_York` (EDT) and `7:00 PM` in `Asia/Almaty` for the same
  moment, and the correct EST/EDT abbreviation resolving on each side of the same DST transition.

## Privacy, retention, audit (PR 304)

Checklist-session workplace-training data already carried privacy-safe projections and a session-
scoped event timeline (PR 290/300). This PR adds the missing tenant-wide, admin-reviewable
**audit trail** for the two categories of sensitive data those projections gate, and formally
defers retention/deletion to an owner decision instead of inventing one.

- **Two new `AuditLogAction` values** (`audit-log.service.ts`): `checklist_location.accessed` and
  `checklist_evidence.accessed`. Both are best-effort (never fail the mutation/read they describe,
  same as every existing `AuditLogAction`) and are written **after** any enclosing transaction
  commits, never inside it -- the same rule PR 300 established for `AuditLogService` writes, to
  avoid duplicate entries on a Serializable-retry.
- **`checklist_location.accessed`** audits administrator reads of another observer's exact
  coordinates (`listLocationCaptures`). Assigned-observer reads are routine and are not logged
  as exceptions. PR 352 removes administrator submission on another observer's behalf; historical
  `location_override` session events and privacy audit entries remain available.
- **`checklist_evidence.accessed`** covers a privileged viewer (`isPrivileged`, i.e. not
  learner-only) opening photo evidence (`getItemPhotoDownload`) for an instance **outside their own
  normal review assignment** -- neither the learner who owns the instance nor its assigned
  reviewer (`checklistInstance.reviewerId`). Routine access within the normal workflow (the
  learner viewing their own evidence, the assigned reviewer reviewing it) is deliberately **not**
  audited here: the pre-existing `checklist_item_result.reviewed` audit action already captures
  that flow, and a per-view entry for every routine review would be noise without added security
  value. When `reviewerId` is unset, any privileged viewer with read access is "outside the normal
  workflow" and is audited, consistent with `assertReviewerCanAccess`'s own unset-reviewer
  semantics.
- **No new retention/deletion code.** The plan explicitly marks retention as undecided ("retention
  не выдумана: до решения помечена как release blocker") and `OPEN_DECISIONS.md`'s house rule
  forbids turning an unresolved decision into an implementation requirement. See
  [`DEC-CHKS-002`](../../status/OPEN_DECISIONS.md#dec-chks-002--workplace-training-session-data-retention-policy)
  for the open retention-period/deletion-mechanism decision this PR registers instead of
  implementing.
- **"Exact coordinates only to policy-scoped roles/objects" and "generic notifications without
  coordinates"** were already satisfied by pre-existing PR 290 code (`listLocationCaptures`'s
  masking, and reminder/notification payloads never carrying `lat`/`lng`) -- this PR adds no new
  masking, only the audit trail around the existing exception paths, plus regression coverage
  (`checklist-scoring-v1.database.spec.ts`) proving the audit trail is written for the override
  cases and stays silent for the routine ones.

## Progressive disclosure and routing contract audit (PR 305)

An audit of the checklist-session module's routing/navigation against the contract table in the
plan doc's "0.1. Прототип и то, как с ним работать" confirmed PR 295-304 already held the line:
exactly one checklist-labelled nav entry per role (`/admin/checklists`, `/instructor/checklists`,
`/learn/checklists`, `/manager/checklists`), no rogue top-level routes, evaluation scales reachable
only via `ScaleManagerDialog` from the builder, score revisions only inside the admin session
report's History tab, "observer unavailable" surfaced as a badge + reassignment CTA (never a
separate page), reminders surfaced as ordinary notifications with no diagnostics UI exposed to
non-admins, and zero occurrences of backend jargon (`ManagerTeamScope`, `OrganizationAccessScopeService`,
`snapshotVersion`, `idempotencyKey`, `P2034`, `denominator`, `worker`) anywhere in `apps/web/src`.

The one real gap: `ChecklistWorkplaceSettings` (PR 286) had a backend service/controller
(`GET`/`PATCH /checklists/workplace-settings`) but **no frontend at all** -- no dialog, no API
client wrapper. Closed in this PR:

- `ChecklistWorkplaceSettingsDialog` (`apps/web/src/features/admin-checklist-sessions/`) -- a
  contextual `Dialog` (same shell as `ScaleManagerDialog`), opened via a "Settings" button in
  `/admin/checklists/sessions`'s header, next to "New session". Not a new nav item or route,
  matching the prototype's `#openAdminSettings` -> `#settingsDrawer` pattern (the prototype uses a
  drawer; this reuses the app's one shared modal primitive instead of introducing a second shell).
- Editable fields: `moduleEnabled`, `highPerformanceThreshold`, `lowThreshold` (PR 350, empty = not
  set, default `null`), `defaultGeolocationPolicy`, `feedbackVisibility`. **`criticalThreshold` is
  deliberately not exposed** (the next sentences about critical/low predate PR 350) --
  `DEC-CHKS-001` (`docs/status/OPEN_DECISIONS.md`) explicitly defers what counts as a "critical"
  session result to an unresolved owner decision, and states the settings UI must not show a
  critical/low band until that decision is made. Building the fields anyway would have turned an
  open decision into a shipped implementation detail.
- `getChecklistWorkplaceSettings`/`updateChecklistWorkplaceSettings` (`shared/api/checklists.ts`)
  are the first frontend callers of this endpoint; `ChecklistWorkplaceSettingsView` (`shared/api/
  types.ts`) mirrors the backend view type minus the two deferred threshold fields.

## Anomaly matrix audit (PR 306)

An audit of the checklist-session module against the plan doc's 17 mandatory anomalies (PR 306
spec) found that most were already correctly handled by PR 285-305, not gaps -- notably anomaly
"403 manager scope" is implemented as 404 (`checklist-session.service.spec.ts`: "throws 404 when
the session is outside the caller scope"), an intentional anti-enumeration pattern already in
place since PR 287/292, and "incomplete mandatory criteria" blocking session completion is not a
gap at all: session and instance completion are deliberately decoupled per
[`ADR_CHECKLIST_SESSION_OVERLAY.md`](../../architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md), and the
client already disables Complete until all required criteria are answered.

Two real bugs and one missing admin surface were fixed in this PR:

- `captureLocationBestEffort()` (`apps/web/src/app/ChecklistSessionConduct.tsx`) collapsed
  `GeolocationPositionError.PERMISSION_DENIED` and `POSITION_UNAVAILABLE` into a single "denied"
  outcome. It now branches on `error.code` and returns a distinct `LocationCaptureOutcome`
  (`'denied' | 'unavailable'`), surfaced via a new pure `describeGeoNotice()` helper as a
  distinguishable inline notice on session start/complete.
- The backend admin location-override endpoint (`POST /checklist-sessions/:id/location`, admin
  override path, audited via `checklist_location.accessed` since PR 304) had no frontend caller.
  Added `LocationOverrideForm` to the admin session report's Files tab (plain `<form>`, matching
  the `RecalculateForm` convention rather than a `Dialog`), gated to missing `start`/`end` capture
  points, requiring an override reason.
- The existing `notFound` variant of `AsyncDataState` (`apps/web/src/shared/asyncData.ts`, already
  present before this PR) was wired into `ChecklistSessionConduct` and
  `AdminChecklistSessionReportPage`'s `useAsyncData` calls so a deleted/inaccessible session shows
  a clear message instead of a generic error.

Explicitly **not** closed in this PR (documented gaps, not silent omissions):

- Checklist archived mid-wizard, photo-rejected, and storage-failure anomalies are covered only by
  generic error handling, not checklist-endpoint-specific tests/messages.
- All-criteria-skipped vs. not-yet-scored: the backend already distinguishes these
  (`ChecklistInstance.scored`, PR 290), but the frontend does not surface the distinction to the
  user.
- `ChecklistSessionReminderWorker` has test coverage for cancelled/completed/orphaned suppression
  (PR 291) but no test for retry-on-delivery-failure.
- Manager analytics no-data and partial-chart-data anomalies lack a true DB-integration test and a
  frontend test respectively.
- The frontend never sends `idempotencyKey` on session create/transition calls, even though the
  backend has fully supported it since PR 301 -- confirmed via grep (`apps/web/src` has zero
  matches for `idempotencyKey`). This is a genuine, unaddressed duplicate-request gap.

## Anomaly matrix follow-up (PR 306-followup)

Closes all 8 gaps left open by the PR 306 audit above. Each was verified with a test against real
data (Postgres or a full frontend render), not just a logic fix:

- **#17 (duplicate create/complete)**: `idempotencyKey` (backend since PR 301) is now actually sent
  by the frontend. `transitionChecklistSession()`/`recalculateChecklistSessionScore()`
  (`apps/web/src/shared/api/checklistSessions.ts`) take an optional `idempotencyKey`; every
  mutating call site (`ChecklistSessionConduct`'s start/pause/resume/complete, the admin sessions
  list's cancel, the wizard's auto-start-on-create, `RecalculateForm`) generates a fresh
  `crypto.randomUUID()` per action.
- **#11 (all-skipped vs. not-yet-scored)**: a new pure `describeChecklistSessionResult()`
  (`apps/web/src/shared/checklistStatus.ts`) disambiguates `pending` / `notScored` / `scored` using
  `instanceStatus`, wired into all four screens that render a session's result (admin sessions
  list, admin session report, manager dashboard, employee list + detail), with a new `notScored`
  string instead of the same blank `—` a still-in-progress session shows.
- **#4 (checklist archived during wizard)**: a new database-integration test
  (`checklist-session-admin-api.database.spec.ts`) against real Postgres proves that archiving a
  checklist in the window between the wizard loading it and the bulk-create request landing aborts
  the whole batch with zero partial `ChecklistSession`/`ChecklistInstance` rows -- the business
  logic was already correct, it just had no test against a real, unmocked `assignChecklist()`.
- **#6/#7 (photo rejected / storage failure)**: `uploadItemPhoto` had zero dedicated tests before
  this PR. New `checklists.photo-upload.spec.ts` covers: rejecting a disallowed MIME type before
  the upload service is ever called, propagating a storage-layer failure instead of swallowing it,
  and deleting the orphaned just-uploaded object when the subsequent `attachItemPhoto` call fails
  (and still surfacing the original attach error even if that cleanup itself also fails).
- **#13 (reminder retry)**: `checklist-session-reminder.worker.spec.ts` now proves a
  `ChecklistSessionReminderDelivery.send()` failure propagates out of the notify job handler
  (rather than being caught and dropped), giving `BackgroundJobsService`'s own queue-level
  attempts/backoff an actual chance to retry, and that a retried attempt succeeds cleanly (the
  handler holds no state of its own to duplicate).
- **#15 (analytics no-data)**: a new database-integration test
  (`checklist-manager-analytics.database.spec.ts`) against real Postgres proves a managed employee
  with zero sessions in the period still surfaces as an honest zero-row (`noCompletionCount`,
  `averagePercentage: null`, empty `distribution`/`trend`), plus a new frontend test asserting the
  dashboard shows an explicit "no employees in scope" message rather than a blank table.
- **#16 (partial chart data)**: a new frontend test renders the manager employee table with a mix
  of a fully-scored row and a zero-sessions row in the same table, asserting neither `null` nor
  `undefined` leaks into the DOM and the no-data row falls back to an explicit `—`.

## E2E, security, accessibility, visual regression (PR 307)

New `apps/e2e/tests/checklist-session-lifecycle.spec.ts` covers 14 of the 15 mandatory E2E
scenarios from the plan doc's PR 307 section against the real browser and frontend, with a real
login/RBAC round-trip -- the checklist-session API itself is route-mocked per test (matching
`checklist-review-workflow.spec.ts`'s established pattern in this repo), so this is frontend
integration coverage, not backend E2E coverage; a controller/RBAC/transaction/scoring/persistence
regression in the checklist-session domain would not fail these tests. That coverage lives
separately, in `checklist-session-recalculate.database.spec.ts`,
`checklist-session-idempotency.database.spec.ts`, `checklist-session.service.spec.ts`, and
`cross-tenant-idor.audit.spec.ts`: the full admin-creates -> observer-conducts-on-mobile
(`context.setGeolocation()`, a real required photo upload via `setInputFiles`) ->
employee-sees-result -> admin-report -> recalculate-creates-revision lifecycle; manager scoped
analytics and drill-down; a checklist edited after scheduling still renders the session's frozen
`templateSnapshot`, not the live edit; a stale-version 409 on a concurrent complete routes to the
existing reload prompt instead of a silent overwrite; an all-skipped session shows PR 306's
`notScored` state instead of a blank result. Anomaly #13 (cancelled session -> no reminder) is
deliberately not an E2E case -- it has no observable UI signal, and is already covered by
`checklist-session-reminder.worker.spec.ts`'s suppression test.

Building this surfaced two real, pre-existing production bugs that no unit test had caught,
because both only manifest across a real mutate-then-rerender cycle a mocked-component test
doesn't exercise:

- **`AdminChecklistSessionsPage`**: `ChecklistSessionWizard`'s `onCreated` immediately called the
  parent's `load()`, which flips `useAsyncData`'s `AsyncDataState` back to `'loading'`. The page's
  own `if (status === 'loading') return <PageState .../>` early-return then unmounts the whole
  page -- including the just-opened wizard's "Сессии созданы" success screen -- for the instant the
  background refetch is in flight, so the user watches their own successful submission get yanked
  away and replaced by a freshly reset, empty wizard. Fixed by deferring the reload until the
  wizard is actually closed (`wizardReloadPending` state), not on creation.
- **`ChecklistSessionConduct`** (worse): every criterion action -- checking an item, attaching a
  photo, saving a comment, skipping, any lifecycle transition -- called `onReload()` after its
  mutation, hitting the identical `'loading'`-unmounts-the-page pattern. Since this component owns
  `stepIndex` (which criterion is currently shown), every single answer silently snapped the
  observer's mobile view back to criterion 1, making a checklist with more than one item
  practically unusable. `AdminChecklistSessionReportPage` had the same bug on score recalculation
  (resetting the selected tab). All three are fixed the same way: `useAsyncData` already exposes a
  `mutate()` escape hatch (merge new data into state without the `'loading'` flip) that none of
  these three call sites used; each mutation already returns the updated object in its response, so
  `mutate()` merges it directly instead of triggering a redundant, state-destroying network reload.
  `useAsyncData` itself is untouched -- it is shared infrastructure used across dozens of unrelated
  screens, well outside this PR's blast radius.

`cross-tenant-idor.audit.spec.ts` (the project's org-scoping matrix, distinct from
`checklist-session.service.spec.ts`'s own equivalent coverage) previously had zero checklist-session
entries; two are added for `ChecklistSessionService.get()`/`listEvents()`, matching the file's
existing mocked-`findFirst`-scoped-by-`organizationId` pattern for every other module.

Accessibility (`@axe-core/playwright`, WCAG AA): admin sessions list + wizard, the mobile observer
"Проведение" tab (375px, matching its actual design viewport), `learn/checklists`, and
`manager/checklists` all report zero violations. Visual regression: zero diffs on the two screens
this PR's fixes actually touch (`admin-checklist-session-report`, `instructor-checklist-session-conduct`);
unrelated screens (`admin-checklist-builder`, `admin-checklist-sessions-wizard`,
`manager-checklist-analytics`) showed small pixel diffs in local verification, consistent with the
Chromium-build-version drift `visual-tests/responsive-matrix.spec.ts` already documents (a fixed
pixel count, not a layout regression) -- confirmed against the pinned CI browser by this PR's own
CI run rather than the local sandbox's mismatched Chromium revision.

## Checklist session change notifications (PR 345)

Authorized single creation, bulk creation and repeat create `checklist_session_scheduled` for
both the assigned employee and observer. A bulk call creates at most one notice per recipient:
the shared observer's notice references the first successfully committed session and opens their
session list. Skipped/failed entries produce no notices. Partial-success transactions remain
independent; the batch deduplication set advances only after commit.

A versioned PATCH that changes the start instant, duration, timezone or observer creates
`checklist_session_rescheduled` for the employee and current observer; reassignment also notifies
the previous observer. A schedule no-op or geolocation-policy-only edit produces no change notice.
Deleting a scheduled session creates `checklist_session_deleted` for both participants. Completion
creates `checklist_session_completed` for the employee only. Overlapping roles/participant IDs are
deduplicated. Recipients are resolved from the session/assignment and must be active, undeleted
users in the same organization; the request cannot supply notification recipients.

Each notice and its `checklists.session-change-notify` outbox event are inserted in the domain
mutation's Serializable transaction. Rollback removes all three writes. Existing keyed create and
lifecycle replay returns the cached response without new notices; competing versioned edits have
one winner. Bulk retains its active-assignment conflict behavior, with no new idempotency-key API.
The notification data contains only `sessionId`; the outbox contains only `organizationId` and
`notificationId`. Titles, names, feedback, scores, location and other people's addresses are never
copied into these change notices or their mail bodies.

Learner links open `/learn/checklists?sessionId=...` through the scoped detail API, including
sessions beyond the first list page. Existing result/feedback masking remains authoritative.
Observers open their existing detail screen; former observers and deleted-session notices open
the appropriate own list because detail access has ended. Unavailable learner detail returns a
localized error with a back action. Generic portal and email copy supports RU/EN/KK/ZH.

The email copy (`checklist-session-notification-text.ts`, chosen by the recipient locale with a Russian
fallback) and the portal copy (`notifications.types` in the web `common.json` files) are two sources of
the same wording; `checklist-session-notification-text.spec.ts` fails CI if they diverge, if an email is
not written in its recipient language, or if the fallback changes (PR 469).

Mail uses the existing `ChecklistSessionReminderDelivery` and common Resend/SMTP capability
(or the existing delivery hook with `kind: session_change`). Without either configured capability,
delivery is a no-op and the portal notice remains durable. Failures propagate for queue retry and
do not roll back the domain operation; SMTP delivery is best effort, not exactly once. Before
sending, the adapter rechecks the notification, recipient organization/status and session deletion.
Deleted sessions suppress queued creation/change/completion mail, reminders and participant
messages. The deletion notice itself is permitted and links to the list. A deletion that occurs
while a provider request is already in flight cannot retract that request.

## Observer deactivation notices (PR 346)

User creation (PR 483, PR 490): `POST /users`, `POST /users/bulk`, and `POST /users/import` accept
optional top-level `role` and `departmentId` (shared by every row for bulk/import). Only an administrator may
supply `role`; other callers receive 403 even for an explicit `learner`. Managers and delegated registrars
receive `learner` automatically. Administrators may omit the role for backwards compatibility.
A manager must select an active department they directly manage (current DIRECT DepartmentManager), or a
descendant; group or reporting-line management alone does not grant placement in an unrelated department.
Department-scoped registrars must select an active department in their own primary department tree;
organization-scoped registrars may omit it. All supplied departments must belong to the requested organization.
The user's organization must match the actor's organization. User, role, primary department membership,
and (for passwordless single creation) invitation token are written in one transaction. Any write failure
rolls back that transaction, including every valid row in a bulk/import batch. Import still reports invalid
rows separately; validateOnly writes nothing. Bulk still requires passwords; import rows may omit them (PR 492, below). Invitation mail is sent
only after commit; unavailable mail keeps the existing one-time link fallback. The creation dialog sends
one POST /users request containing the chosen role and department, with no subsequent POST /memberships.
Delegated registrars also get 403 for `role` in `PATCH /users/{id}` and 404 for users outside their scope or
holding a role above `learner`.

User import rows (PR 492): a `POST /users/import` row may omit `password`; such a row creates an `invited` user with an
invitation (same token, expiry and mail as single creation, written in the batch transaction, sent after commit in groups of
ten; `invited` and `invitationDelivered` in the row report say whether mail went out). A row may also carry `department`
(title, case-insensitive, active departments of the organization) and `role` (a built-in role key or its name in any interface
language) which win over the batch `departmentId`/`role`. A title that matches no department, matches several in the allowed
area, or lies outside the registrar's tree, an unknown role, and a role from a non-administrator each fail that row only
(`Department not found`, `Department name is ambiguous`, `The department is outside your area`, `Role not found`,
`Roles are granted by an administrator`). A department-limited registrar may leave the batch department empty when every
row names its own (`Department is required` otherwise). Rows with a password and no placement behave as before. The
web page splits large files into requests of at most 100 rows; a second upload of the same file creates nobody twice
(`User email already exists in organization`).

`POST /users/{id}/reset-password` (administrator, manager of the team, or a custom role with `user.reset-password`)
issues a one-hour single-use reset link for an active user in the caller's scope (`404` outside it, `409` for an inactive
user) and revokes any earlier unused link. The link is emailed to the user when mail is configured and delivery succeeds
(`{ delivered: true, expiresAt }`); otherwise the response carries it once as `resetUrl` for the caller to hand over
(`delivered: false`). The user sets a new password on `/password-reset`, which also ends their sessions. Audit:
`user.password_reset_issued` (actor, target, `delivered`, `delegated`).

`PATCH /users/{id}/status` returns `observerSessions` (the user's unfinished sessions as observer:
`scheduled`, `in_progress` or `paused`, not deleted) next to `orphanedCourses`. `GET /users/{id}/status-impact`
returns `{ observerSessions, soleInstructorCourses: [{ id, title }], openAssignments, subordinates, managedDepartments }`
for the same user before the change is confirmed; it uses the same role policy and team scope as the status change, and an
out-of-scope or foreign-tenant user is a 404.

PR 495 -- archive and restore. `PATCH /users/{id}/status` accepts `status: "archived"` together with `confirm: true`; without
`confirm` the answer is `409` and nothing changes (the screen reads the impact first). Archiving ends every session at once, closes
sign-in (an archived user gets the same `401` as for a wrong password), keeps memberships, assignments, progress and reports, and keeps
the email reserved for the same record (no second record with that email). Only an administrator archives or restores (a manager gets
`403` and can still block); archiving yourself or the last active administrator is `409`; an archived user cannot be blocked, only restored.
`status: "active"` on an archived user restores them; a person who never signed in and has an invitation returns to `invited` and
receives a fresh invitation (`invitation` in the answer). Audit: `user.archived`, `user.restored`. `GET /users?status=archived` lists the archive.
PR 498 -- every successful sign-in (password, QR, badge) stamps `User.lastLoginAt`. Restoring an archived user returns a person who never signed in (no `lastLoginAt`) and still has an invitation to `invited` with a fresh link; a person who has signed in returns to `active`.

PR 497 -- bulk actions. `POST /users/bulk-actions` takes `{ action, userIds | filter, departmentId?, confirm? }` with `action` one of `suspend`,
`activate`, `archive`, `move` (needs `departmentId`) and `resend` (a new invitation). The target is exactly one of `userIds` (1-200) or
`filter: { search?, status? }` ("everyone matching the list filter" inside the caller's scope; more than 500 matches is `400`). The answer is
`{ action, summary: { requested, done, unchanged, failed }, items: [{ userId, status, reason? }] }` with `status` one of `done`, `unchanged`
(already in the target state: repeating a batch changes nothing), `notFound` (also out of the caller's team scope), `forbidden`, `conflict`,
`rateLimited`, `failed`, and `reason` one of `self`, `lastAdmin`, `archived`, `adminOnly`, `invited`. A refusal for one person never stops the
others. Every person goes through the same rules as `PATCH /users/{id}/status`: nobody blocks or archives themselves, and the last active
administrator can be neither blocked nor archived (this guard now also applies to the single-user route). `archive` is administrator-only (a manager gets `403`)
and needs `confirm: true` (`409` without it); `POST /users/bulk-actions/impact` with the same target returns the summed impact
`{ users, observerSessions, soleInstructorCourses (count), openAssignments, subordinates, managedDepartments }` for the confirmation. `move` closes
the person's current primary department membership today and opens the new one (the department must be active and inside the caller's area;
`404`/`403` otherwise); an archived person is `conflict` with reason `archived`. Audit: the single-user actions keep their own records
(`user.status_changed`, `user.archived`, `user.restored`, `user.department_changed` for `move`) and every batch adds one `user.bulk_action`
(action, counts, selection or filter, department).

PR 499 -- custom user fields. Definitions (administrator): `GET /user-fields[?includeArchived=true]` → `{ items }` of `{ key, labels{ru,en,kk,zh}, type: text|number|date|list|phone|boolean, required, unique, searchable, options: [{ key, labels, archived? }] | null, visibleTo, editableBy (subsets of manager, self), sortOrder, archived, valueCount }`; `POST /user-fields` (`key` `^[a-z][a-z0-9_]{1,39}$`, labels in all four languages, `options` for `list` only; `unique` and `searchable` only for text, number and phone; a taken key is `409`); `PATCH /user-fields/:key` (key and type are immutable; an option cannot be removed, only marked `archived`; turning `unique` on with existing duplicates is `409`); `POST /user-fields/:key/archive|restore` (values are kept); `PUT /user-fields/order` `{ keys }` (every active key once); `DELETE /user-fields/:key` (only an archived field, `409` otherwise; removes every value, answers `{ deleted, key, valueCount }`); `POST /user-fields/template` brings back only the missing fields of the ready-made set (employee_number, whatsapp, telegram, hire_date, work_schedule) and leaves existing ones as the administrator changed them. The set is created automatically on the first use of the fields of an organization (existing `users.shift` texts become options and values of work_schedule) and is ordinary data afterwards: nothing recreates a deleted field except the template call. `GET /user-fields/visible` (the person's own view) and `GET /user-fields/for-users` (manager/administrator view) return `{ items: [{ key, labels, type, required, unique, searchable, options (active), sortOrder, editable }] }`. Values: `customFields: { key: string | number | boolean | null }` in `POST /users`, `PATCH /users/:id`, import rows and `PATCH /auth/me/profile`; `null` or an empty string clears a non-required field. The server checks by type (text up to 500 characters; number up to 1e12; date `YYYY-MM-DD`; phone; boolean; list: an active option, or the archived one the person already holds), required (on creation, and a required field cannot be cleared) and uniqueness by normalized value (case and spacing ignored; `409`). An unknown, archived or invisible key is `400`, a visible field the caller may not edit is `403`; nothing is written when any value is refused. Responses of `GET /users`, `GET /users/:id`, `POST /users`, `PATCH /users/:id` and `GET /auth/me/profile` carry `customFields` with the fields the caller may see only. `GET /users?search=` also matches values of searchable fields the caller may see; `fieldKey` with `fieldValue` filters by equality. `shift` stays a synonym of `work_schedule` for one release: writing either updates the other. Import: a row may carry `customFields`; a refused row is skipped with its reasons and nothing of it is written; `POST /users/bulk` answers `409` while a required field exists. Audit: `user_field.created|updated|archived|restored|deleted|reordered|template_applied` for definitions; `user.updated` and `user.profile_updated` list the changed field keys and carry old and new value only for unique fields.

When an `active` user becomes `suspended` and has at least one unfinished session, one
`checklist_session_observer_deactivated` notice and one `checklists.observer-deactivated-notify`
outbox event are written per active admin of the organization, in the same transaction as the status
change. The deactivated user is never a recipient. Repeating the same status, activation and
deactivation without unfinished sessions write no notices. The notice data holds only `observerId`
and `sessionCount`; the link is `/admin/checklists/sessions?observerId=...`. Reassignment stays the
existing "change time or observer" session action; no new reassignment action exists.

Mail reuses `ChecklistSessionReminderDelivery` (Resend/SMTP, or the delivery hook with
`kind: observer_deactivated`). Before sending, the adapter rechecks that the recipient is an active
admin of the same organization and that the link is the server-authored admin sessions link. Without
a configured capability delivery is a no-op and the portal notice remains. The audit entry
`user.status_changed` carries `observerSessions` in its metadata.

## Configurable observer selection (PR 351)

`GET/PATCH /checklists/workplace-settings` adds `observerEligibility` (`any_user`, `selected_roles`,
`selected_users`), `observerRoles` (system-role array) and `observerUserIds` (UUID array, maximum 500).
Missing settings rows and migrated rows both default to `selected_roles` with instructor/manager/admin,
not instructor alone. Empty selections deliberately allow no new observer. PATCH remains admin-only.
Duplicate role/user entries and unknown roles are rejected by the schema. Newly added user IDs must
belong to active, undeleted users of the authenticated organization; previously configured inactive
IDs may remain when changing unrelated settings, but cannot appear as eligible candidates.

Observer participant lookup uses the same eligibility filter as single/bulk/repeat creation and
observer reassignment. It always excludes blocked/deleted/foreign users, supports search and stable
pagination, and retains instructor own-only lookup/creation restrictions. An invalid observer is
rejected before session writes. Eligibility is rechecked inside the session write transaction.
Time-only rescheduling and reads/conduct of an existing assignment do not revalidate eligibility;
changing the selection never rewrites session participants or snapshots.

For the admin editor only, GET includes `selectedObserverUsers` with tenant-scoped names/email/status
for configured undeleted people. Other settings readers do not receive this roster projection.
The editor uses the existing admin user search, preserves choices across searches/pages, and can
remove unavailable entries. The settings audit includes previous and updated values; the preceding
state and update are read/written in a Serializable transaction.

PR 351 changes selection; PR 352 separately grants own-session conduct for all roles. Observer action scope
remain enforced. The own-session read/run grants and entry points for non-instructor roles are PR 352.
An assigned instructor removed from the eligible selection retains their existing session access.
