# Checklists: analytics and reports

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Manager analytics, admin session report and auditable score recalculation.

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
