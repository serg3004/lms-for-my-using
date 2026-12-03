# Checklists: observers and employee view

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Observer conduct screen, employee view and feedback visibility, observer reassignment, change notifications, deactivation notices, observer selection.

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
