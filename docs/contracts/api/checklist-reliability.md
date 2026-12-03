# Checklists: reliability, privacy and audits

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Concurrency and idempotency, timezone, privacy and retention, routing and anomaly audits, end-to-end checks.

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
