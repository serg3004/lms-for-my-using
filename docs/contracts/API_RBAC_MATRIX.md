# API RBAC semantics

> **Status:** `CURRENT` human semantics / invariants.
>
> **Security authority:** role policies, guards/access decorators and scoped service policies in current code. This document does not maintain a hand-written role/policy/controller inventory.

## Current inventory

The readable current role/policy inventory is generated from owners in [`../generated/RBAC.md`](../generated/RBAC.md). Role existence is owned by Prisma/shared role definitions; permissions are owned by `apps/api/src/modules/auth/roles.ts` plus guards/access decorators.

Generated inventory is derived evidence, not a replacement authority.

## Access classification

Every HTTP handler must have an explicit access classification:

- public;
- authenticated;
- role-policy protected.

`RolesGuard` is fail-closed for role-protected handlers when required policy metadata is missing. Authentication-only endpoints enforce authenticated access without inventing a role permission.

`@AuthenticatedAccess()` is honoured only on controllers that use `AuthGuard` alone: on a controller with `RolesGuard` a handler without `@Roles(...)` answers 403 "Missing role policy" to everyone. `GET /assessment-images/:id` (the signed link of a test picture) was such a handler until PR 632; it now uses `assessmentsRead` and the catalog action `assessment.read`.

## Permission catalog for custom roles (PR 479)

Custom roles (stage 12, `docs/archive/completed-plans/CUSTOM_ROLES_IMPLEMENTATION_PLAN.md`) are built from a fixed catalog of actions, not from free strings. The catalog lives in `packages/shared/src/permission-catalog.ts` and is shared by the API and the web: each action has a key, a group (checklists, courses, longreads, tests, reviews, reports, users), the scopes it allows (`own`, `assigned`, `team`, `department`, `organization`), a `delegable` flag, the actions it requires, and labels in RU, EN, KK and ZH. Grants of custom roles are only added (union); taking a right away is done by the rights matrix (stage 28.9, below).

The API adapter (`apps/api/src/modules/auth/permission-catalog.adapter.ts`) names, for every action, the `rolePolicies` entry that decides it today, so the five built-in roles keep exactly their present rights. `permission-route-map.ts` states which action(s) each role-protected endpoint of the seven areas needs. The audit test `permission-catalog.audit.spec.ts` fails when a route is missing from the table, an action has no route, a controller outside the seven areas is not listed with the reason it stays out, or the table and `rolePolicies` disagree for any of the five roles. The catalog is not yet enforced at run time: until PR 480 and PR 481 nothing reads it for access decisions, and behaviour is unchanged.

Never delegated to a custom role: managing roles, granting `admin`, anything across organizations, security settings and deleting the organization (`NON_DELEGABLE_CAPABILITIES`); inside the catalog, who may act as an observer (`checklist.access.settings`) also stays with the administrator. `validatePermissionGrants` is the single check for a grant set (unknown action, not delegable, scope outside the allowed list, missing dependency such as conducting a session without reading the library).

## Custom role storage and effective rights (PR 480)

Tables `custom_roles` (organization, unique name, `state`, `version`), `custom_role_permissions` (role, catalog action, scope; unique per role, action and scope) and `user_custom_role_assignments` (organization, user, role, `state`; unique per user and role) hold the roles. Foreign keys are composite with `organization_id`, so a role, a user and a grant from different organizations are refused by the database. `apps/api/src/modules/custom-roles` computes the effective rights as the union of the built-in roles (adapter) and the active custom roles, and returns, for each action, the scopes and a filter that always carries `organizationId`. Archived roles, unknown actions, non-delegable actions and scopes the action does not allow add nothing. `Organization.customRolesEnabled` (default off) turns custom roles on per organization; with it off the result equals `rolePolicies`, which `diffBuiltInDecisions` checks for every role. Edits use the role `version`: a stale version answers 409. `RolesGuard` reads it for the connected areas (checklists since PR 481, see below).

## Custom roles on route checks (PR 481-483)

`RolesGuard` asks `EffectivePermissionsLookup` (once per request) for the user's effective rights whenever the route is in `permission-route-map.ts` and one of its actions is connected (`customRoleEnforcedAction`: every catalog action). A route opens when a built-in role or an active custom role of the same organization holds one of its actions. With `Organization.customRolesEnabled` off, with an archived, revoked or foreign role, or for a not yet connected action, only the built-in roles decide, exactly as before. Routes outside the map, and routes the built-in roles already allow, behave as before.

Services size a request by `currentUser.roles`, so `resolveCustomAccess` (`auth/custom-role-access.ts`) carries a granted scope into the request, for this request only, nothing stored and nothing in the token. `admin` is never added and a custom role never takes a built-in right away.

| Area | Built-in sizing | `own` | `team`, `department` | `organization` |
| --- | --- | --- | --- | --- |
| Checklists (`checklist.*`) | instructor and mentor: whole organization; manager: team; others: own rows | nothing added (own rows already apply) | adds `manager`, unless the user already has a wider role | adds `instructor`, unless the user already has a wider role |
| Courses, lessons, materials, longreads, tests (`course.*`, `lesson.*`, `material.*`, `longread.*`, `assessment.*` except attempts) | instructor: own courses (`CourseAccessPolicy`); everyone else: the organization | adds `instructor` when only a custom role opened the route (own courses; the creator of a course becomes its instructor) | not offered by the catalog | removes `instructor` (not narrowed to own courses) and lifts the learner view (`isOrgWideGrant`) |
| Test attempts and results (`assessment.attempt.read`, `assessment.attempt.result.read`) | manager: team; instructor: own courses; administrator: all | when only a custom role opened the route, rows are narrowed to the user's own attempts (`isOwnOnlyGrant`, `attempt-scope.ts`) | adds `manager` (team scope) | removes `manager` and `instructor`; result detail is open to the viewer (`isOrgWideGrant`) |
| Reports (`report.*`) | manager: team; instructor: own courses (course analytics); administrator: all | not offered | adds `manager` | removes `manager`; course analytics treats the viewer like the administrator for data scope (`isOrgWideGrant`) |
| Users (`user.read`, `user.create`, `user.import`, `user.update`, `user.deactivate`, `user.reset-password`) | administrator: whole organization; manager: team (read), create and change as before | `department`: the registrar's own primary department with its descendants; `organization`: the whole organization; both make the user a delegated registrar (below) | `team` (read only) adds `manager` | not offered; the organization scope is the registrar of the whole organization |

**Removing a built-in role.** `DELETE /memberships/{id}` (`rolePolicies.membershipsDelete`, administrator only, answers 204) takes one built-in role away from a user of the caller's organization (another organization's or unknown id answers 404). The organization always keeps at least one administrator and an administrator cannot remove their own administrator role (both 409). The removal is written to the audit log as `membership.revoked` with the actor, the target user and the role; it applies from the next request, because roles are read from the memberships on every request. Granting and removing roles stay administrator-only and are never delegable through a custom role.

**Delegated registrar (PR 483).** A user who reaches a user route only through a custom role (no built-in administrator or manager role opened it; `customUserScope` flag set by `RolesGuard`) is limited by `UsersService` through `user-registrar-access.ts`: new users (`POST /users`, `/users/bulk`, `/users/import`) must name a `departmentId` inside the registrar's department tree (any active department for the organization scope; 403 outside it), are created as `learner` and get a primary department membership in the same transaction; reading, editing, suspending and the status impact work only for people whose primary department is in the registrar's tree and who hold no role above `learner` (everyone else answers 404, so the existence of administrators, managers or other departments is not disclosed); the registrar never changes themselves, never sends `role` (403, roles and custom roles stay with the administrator), and cannot use `/memberships`, role management or organization settings (administrator-only routes stay closed). Created, changed and suspended users are written to the audit log with the actor, the target and `delegated` (the scope) and, for new users, the department. Built-in administrators and managers keep their behaviour; `POST /users/{id}/reset-password` (`user.reset-password`) follows the same filters and issues a one-time reset link (emailed, or returned once to the caller when mail is not configured).

**Activation QR (PR 504).** An administrator or a manager with invitation scope may issue or revoke personal codes for eligible invited employees in that scope. Only an administrator may view or rotate the shared code of their own organization or one of its active departments. QR inspection and identity activation are public. Both use IP and code limits, and activation also verifies the employee number and full name. Shared department codes identify the organization on the activation page.

**Pending invitations (PR 491).** The invitation list, single or batch resend, revoke, and extend require the built-in administrator or manager role. Administrators operate within their organization, and managers within their assigned team. Mutations return 404 for users outside this scope or no longer invited; batch resend applies the same check to each ID.

`department` is resolved for checklists, tests and reports like `team` (managed departments, groups and reporting lines through `OrganizationAccessScopeService`). A user who holds a narrower built-in role and a wider custom grant for the same action gets the wider scope. The opposite mix, a custom `team` grant on top of a built-in course-scoped instructor, gives the intersection, never more than either grant. `assessment.attempt.start` is always the user's own attempt and needs no sizing.

Tests: `custom-role-access.spec.ts` runs the real guard over every role-protected route for every connected action and scope (a grant opens exactly the routes of its action, never a route of a not connected area, built-in roles unchanged) and checks `resolveCustomAccess` for all four areas; `custom-roles-checklists.database.spec.ts` and `custom-roles-learning.database.spec.ts` run over HTTP and PostgreSQL (switch on and off, revoke, archive, own and organization scope of courses, a longread author who does not edit courses, own, team and organization attempts, course reports).

**Role management (PR 484).** `rolePolicies.customRolesManage` is `['admin']`: every `/custom-roles` route is open to the administrator only, and managing or granting roles is not a catalog action (`role.manage` is never delegable), so a custom role cannot open these routes. `GET /me/permissions` is open to any signed-in user and reveals only their own rights. Tests: `custom-roles-api.database.spec.ts` (HTTP and PostgreSQL: 403 for other roles, validation 422, 409 on a stale version, isolation of two organizations, assignment, revocation and archiving effective on the next request, audit with the grant difference).

**Acceptance (PR 486).** `custom-roles.acceptance.spec.ts` drives every role-protected route of the seven areas through the real `RolesGuard` for a plain learner who holds one custom role: the grant of an action (in every scope the catalog allows) opens exactly the routes of that action and none else; no role, the organization switch off and an archived role keep every route closed; a not delegable action is refused by `validatePermissionGrants` and adds nothing when stored. `custom-roles-acceptance.database.spec.ts` repeats this on PostgreSQL over HTTP with one probe per area, checks that a revoked role stops on the next request and that turning the switch off and on again loses no roles or assignments. The rollout and rollback procedure is `docs/runbooks/CUSTOM_ROLES_ROLLOUT.md`.

## Role policy vs object scope

A role policy answers whether a role may call a class of operation. It does **not** automatically authorize every object instance.

Course-scoped authorization is enforced separately by `CourseAccessGuard` and its metadata/policies under `apps/api/src/modules/course-access/`. Instructor access to course-bound resources therefore depends on current ownership/scope data, not merely on possessing the instructor role.

Manager team/object scope is enforced by its dedicated query/policy layer. Frontend navigation visibility is never a security control.

Group mutations use separate role and object-scope checks. Administrators may create and update groups and change their manager set tenant-wide. Managers may only add or remove members of an active group that they already managed before the mutation starts; they cannot change any group's manager set. Every group, membership, manager relation, and target-user lookup remains constrained to the authenticated tenant. A denied mutation occurs before any write and therefore cannot expand the manager's downstream user, assignment, progress, or report scope.

Department and department-type mutations (tree CRUD, move/reparent, archive/restore) are admin-only role policies with no manager object scope yet; a manager-scope layer for departments, if introduced, will be a future documented change here. Reparenting a department is additionally guarded at the data layer: the move runs in a Serializable transaction with bounded retry on serialization failure, and rejects a move that would create a cycle or exceed the maximum tree depth before any write, so two concurrent conflicting moves can never both commit.

Organization-structure CSV preview/commit, durable history reads and section counts (`GET /org-structure/counts`) use the same admin-only Department role policies. Preview tokens are also bound to the authenticated actor and tenant; role authorization alone cannot commit another actor’s preview.

Department membership (create/close/transfer/bulk-transfer, and reading a department's current users or a user's full membership history) is likewise admin-only for now. Two data-layer invariants back the role check regardless of caller: a partial unique index allows at most one current (`effectiveTo IS NULL`) primary membership per user, and another allows at most one current membership per user/department pair, so a race between two concurrent transfers for the same user can never leave more than one current primary — the losing request gets a conflict, not a corrupted state. A transfer or bulk transfer additionally rejects assigning an inactive user or an archived department before any write.

Department manager (create/close a DIRECT or FUNCTIONAL manager assignment, switch a department's manager inheritance mode, and reading a department's effective manager set) is admin-only. A manager relation never grants the `manager` RBAC role by itself and does not require the user to hold a Department membership. Two data-layer invariants mirror the membership ones: a partial unique index allows at most one current manager per (department, user, type), and another allows at most one current primary manager per (department, type). Switching a department's `directManagerMode`/`functionalManagerMode` to `INHERIT` is rejected while current local managers of that type still exist, so a mode switch can never silently hide them; the caller must close them first.

Position (the tenant-scoped job-title catalog, and reading/creating/updating/archiving/restoring positions) is admin-only, mirroring the department-type role policy. `UNIQUE(organizationId, code)` rejects a duplicate code within the same tenant before any write. A Position is never hard-deleted, only archived: an archived Position remains valid on historical and existing Department memberships, but the membership create/transfer/bulk-transfer endpoints reject assigning an archived (or cross-tenant) Position to a new current relation. Legacy `User.position` is unaffected by this catalog for now.

Stage 27.8: competencies (`/competencies`, required level per position, gaps, assigning courses for gaps) use `positionsRead`/`positionsWrite` (admin), structure snapshots (`/org-structure/snapshots`) use `departmentsRead`/`departmentsWrite` (admin), and the dynamic-group rule preview and sync (`/groups/rule-preview`, `/groups/{id}/sync`, `/groups/sync-dynamic`) use `groupsWrite` (admin).
Stage 28.8: the organization screen (`/org-structure/overview`, `departments/{id}/head|see-below|team|dissolve`, `team-members/{id}`, `transfers`, `sync`, `sync/check`, `lines`) reads with `departmentsRead` and changes with `departmentsWrite` (admin); the positions screen (`/org-structure/positions`, `{id}/courses`, `{id}/apply`) uses `positionsRead`/`positionsWrite` (admin); `DELETE /groups/{id}` uses `groupsWrite` (admin). Every record is looked up in the organization of the session, an identifier of another organization gives 404. A deputy of a department sees the reports the head sees, and the flag `see_below` limits both to the department itself; the other team roles give no access.
Stage 27.9: course auto-assignment rules (`/assignment-rules`: list, preview, create, update, delete, run now) are read with `organizationsRead` and changed with `organizationFeaturesWrite` (admin only).

Stage 27.17: the escalation rules (`GET/POST /escalation/rules`, `PATCH/DELETE /escalation/rules/:id`), their journal (`GET /escalation/log`) and the run on demand (`POST /escalation/run`) use `escalationManage` (admin) and always work inside the caller's organization; the channels of a person (`/notification-preferences`) use `notificationsRead`/`notificationsWrite` and only touch the caller's own row.

Stage 27.10: `PATCH /assignments/{id}/due` (move the due date of an open assignment, 409 for a closed one), `POST /assignments/reminders` (remind up to 50 learners) and `DELETE /assignments/{id}` (soft delete) use `assignmentsCreate` (admin, manager, instructor) with the same organization scope as creation. They write the audit actions `assignment.due_changed` and `assignment.deleted`; learners get the notifications `assignment_due_changed` and `assignment_reminder`.

PositionCourse (the position-to-course requirement catalog: create/update/archive/restore/read) is admin-only, mirroring the Position role policy. `UNIQUE(organizationId, positionId, courseId)` rejects a duplicate requirement row before any write, and never creates a Position or a Course as a side effect. Assignment creation (`assignmentsCreate`: admin/manager/instructor) now additionally accepts a `departmentId` target — the exact-one-of `userId`/`groupId`/`departmentId` rule is enforced both by a Zod refinement and, defense in depth, by a database CHECK constraint (`num_nonnulls(...) = 1`); no manager object-scope restriction is applied to a department target yet (deferred to PR 278's `OrganizationAccessScopeService`). Learner eligibility for recording progress on a course is decided by a single `LearningTargetResolverService`, which resolves every current source (direct assignment, group, department, position, self-enrollment) fresh on each check — removing one source never revokes access if another still grants it, and there is no separate stored "entitlement" state to fall out of sync.

`OrganizationAccessScopeService` (`apps/api/src/modules/organization-access-scope/`) is the central object-scope layer PR 278 introduces to close the department-target gap left open above: it unions the existing ManagerGroup scope with a manager's current, literal, **DIRECT**-type `DepartmentManager` rows (never `FUNCTIONAL`, which stays metadata-only and grants no data scope) plus every descendant department, deduped against the Group branch. `DepartmentManager` alone never grants the `manager` RBAC role — the role check and the object-scope check are independent, and both must hold. Effective users of a department scope are current (`effectiveTo IS NULL`) **primary** memberships only; an additional (non-primary) membership never extends scope. This service is a `Prisma.WhereInput` builder consumed by `ManagerService` (team summary, overdue reminders) and `ReportsService`, not a Nest guard — it runs downstream of, and stays fully separate from, the tenant-level `OrganizationScopeGuard` and role-level `RolesGuard`. `GET /reports/summary` now accepts optional `departmentId`/`includeDescendants` query parameters: without them, scope is exactly the pre-PR-278 Group-only behavior (unchanged); with them, the requested department's population (current primary memberships in that department, or its subtree when `includeDescendants=true`) is **intersected** with the caller's `OrganizationAccessScopeService` scope, so a manager requesting a sibling or foreign-tenant department resolves to an empty population rather than an error or a leak. `GET /reports/admin-dashboard` is unaffected (admin-only, tenant-wide, no manager scope was ever applied there). ReportingLine (PR 279) is a planned third union branch, not yet implemented.

ReportingLine (personal manager relations, `DIRECT`/`FUNCTIONAL`/`PROJECT`, separate from the Department tree) mutations (`POST /reporting-lines`, `PATCH /reporting-lines/:id`, `POST /reporting-lines/:id/close`) and reads (`GET /users/:id/reporting-lines`, `GET /users/:id/effective-manager`) are admin-only, mirroring DepartmentManager. `employeeId == managerId` is rejected both by a Zod refinement and, defense in depth, by a database CHECK constraint. Only `DIRECT` edges participate in cycle detection: creating a `DIRECT` line runs inside a Serializable transaction with bounded retry that rejects any edge which would close a cycle in the manager hierarchy (verified concurrency-safe: two racing creates that would together form a cycle can never both commit); `FUNCTIONAL`/`PROJECT` edges skip this check entirely, since they never chain into that graph. `GET /users/:id/effective-manager` resolves a fixed fallback chain: a current primary `DIRECT` ReportingLine wins; otherwise the employee's current primary Department's effective primary `DIRECT` manager (same LOCAL/INHERIT/MERGE computation as `department-managers`); otherwise `null`. `OrganizationAccessScopeService` (PR 278) gains a third union branch here: direct and transitive `DIRECT` reports of the actor (a manager managing a manager managing an IC sees the whole chain), gated on the same `RBAC role = manager` requirement as the Group and Department branches, deduped against them, and never extended by a `FUNCTIONAL`/`PROJECT` relation or by a DepartmentManager/ReportingLine row that only exists in another tenant.

Checklist review object scope reuses that complete `OrganizationAccessScopeService` union. A manager can read or mutate a checklist instance through the review endpoints only when its learner belongs to the manager's effective Group ∪ Department DIRECT ∪ ReportingLine DIRECT scope; pending-review, review-queue, and checklist-analytics queries apply the same restriction in Prisma before rows are returned. Admin access remains tenant-wide. The workplace-training `ChecklistSession` parent policy follows the same rule for managers, restricts an instructor to rows where they are the assigned `observerId`, and restricts a learner to sessions whose `ChecklistInstance.userId` is their own; session events, location captures, and item evidence inherit this parent check rather than trusting a nested-resource UUID. A user holding both manager and instructor roles receives the union of their effective-manager scope and assigned-observer scope, never tenant-wide access. `ChecklistReviewAccessService.sessionScope()` implements this read/scheduling policy. Conduct actions use the narrower `observerActionScope()` described below, including for multi-role callers (PR 349); creation authorizes the target learner separately through `participantLearnerScope()` (PR 331).

OrgExternalReference (a tenant-scoped mapping from an internal Department/DepartmentType/Position to an external HRIS/SCIM system's identifier, PR 283 -- readiness only, no connector) mutations (`POST /org-external-references`, `DELETE /org-external-references/:id`) and reads (`GET /org-external-references`, `GET /org-external-references/resolve`) are admin-only, mirroring Position/DepartmentType. Creation is create-only, never an upsert: a duplicate (organization, sourceSystem, entityType, externalId) is always rejected by a database unique constraint, even when it would point at the same internal entity, so an external id can never be silently remapped to a different entity -- a caller must explicitly delete the existing mapping first. The mapped `entityId` is validated to exist in the caller's own tenant at creation time but is never a foreign key from `org_external_references` to the target table (a polymorphic reference keyed by `entityType`, the same pattern `OrgStructureEvent.entityId` already uses); archiving the target entity never deletes its mapping history, and resolving a mapping never reactivates an archived entity -- `GET /org-external-references/resolve` reports the target's current status for the caller to act on. No `USER` entity type, SCIM endpoint, HRIS polling, webhook sync, or background reconciliation exists yet.

ChecklistWorkplaceSettings (`GET/PATCH /checklists/workplace-settings`, tenant-scoped configuration for the planned Checklist "workplace training session" mode, `docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md`) splits read and write role policies: `checklistWorkplaceSettingsRead` (admin/manager/instructor/learner) mirrors `themeSettingsRead`, since every role's future session UI needs to read `moduleEnabled`/`feedbackVisibility`/`defaultGeolocationPolicy` to decide what to render; `checklistWorkplaceSettingsWrite` is admin-only, mirroring `themeSettingsWrite`. `organizationId` is always the caller's own from `currentUser`, never a request parameter or body field, so there is no tenant-scope check to bypass. A tenant that has never written a settings row reads back the documented safe defaults (`moduleEnabled=true`, `highPerformanceThreshold=90`, `criticalThreshold`/`lowThreshold` both `null` pending `docs/status/OPEN_DECISIONS.md` DEC-CHKS-001, `defaultGeolocationPolicy=off`, `feedbackVisibility=after_completion`) rather than a 404 or an empty object, and a read never creates a row as a side effect. `moduleEnabled` is changed by an administrator only (`checklistAccessSettingsWrite`); while it is `false` the session routes that create or conduct a check answer `403` with detail `workplace_checks_off`, reading stays open.

`ChecklistSession` lifecycle endpoints (PR 289: `POST/GET /checklist-sessions`, `GET /checklist-sessions/:id`, `GET /checklist-sessions/:id/events`, `PATCH /checklist-sessions/:id`, and `POST /checklist-sessions/:id/{start,pause,resume,complete,cancel}`) split into action-specific role policies rather than reusing the review policies above, because scheduling/running a session is a distinct action from reviewing a submitted checklist: `checklistSessionsRead` (all system roles) covers every `GET` route, gated by `sessionScope()` above; `checklistSessionsManage` (admin/manager) covers scheduling, `PATCH` (reschedule), and `cancel` -- the actions a manager scheduling training performs; `checklistSessionsRunOwn` (all five system roles since PR 352, always limited to the assigned observer) covers `start`/`pause`/`resume`/`complete` -- the actions only the assigned observer performs while running the session. Reschedule and cancel require the row-level `sessionScope()` check. Start/pause/resume/complete instead require `observerActionScope()`: since PR 352 always `{ observerId: user.id }` for every role, including admin (before PR 352 it was unrestricted within the tenant for admin). A manager+instructor may read their team's sessions but cannot conduct another observer's session (404). A cached transition response is returned only after checking current object access; reusing a key for a different session returns 409, while an authorized replay of the same session remains idempotent without duplicate events. `reschedule`/observer-reassignment is rejected (400) once a session has left `scheduled`, enforcing "no participant changes after start" independently of role.

Skip (PR 290: `POST /checklist-instances/:instanceId/items/:itemId/skip`) reuses `checklistItemResultsWrite` (admin/manager/instructor/learner) -- the same policy as the existing submit-result endpoint -- since skipping is just another way of resolving a criterion, gated by the same reviewer-access/self-instance ownership check `submitItemResult` already applies (`assertReviewerCanAccess` for non-learners, `instance.userId === requester` for a learner). No new role policy was introduced for it.

Geolocation capture (PR 290: `POST /checklist-sessions/:id/location/:point`, `GET /checklist-sessions/:id/location`) reuses the session policies above rather than adding new ones: `checklistSessionsRunOwn` (all five system roles since PR 352, always limited to the assigned observer) for submitting a capture -- mirroring who is allowed to actually run the session -- and `checklistSessionsRead` (all system roles) for listing captures. Submission uses `observerActionScope()`; listing uses the read-oriented `sessionScope()`. Row-level identity inside the handler (not a role) decides who sees raw coordinates: the assigned observer and admin get the full row, everyone else with read access gets a redacted projection (`capturePoint`/`status`/`capturedAt`/`capturedBy` only) -- a manager holding `checklistSessionsRead` can confirm a capture happened without learning where. Since PR 352 nobody who is not the assigned observer reaches this endpoint, an admin included: the request is rejected earlier by `observerActionScope()` (404), even for a caller who also holds manager team access. The `location_override` event is kept only for records written before PR 352.

Session creation and participant lookup (PR 292, extended by PR 331) accept either `checklistSessionsManage` or the new `checklistSessionsCreateOwn` policy (instructor). The latter grants single/bulk creation and lookup, without granting PATCH, cancellation, repeat or another observer's lifecycle actions. An instructor without scheduling rights must submit their own `observerId`; a different UUID, including a foreign/nonexistent one, returns 404 before writes. Observer lookup for such callers returns only themselves. Admin/manager scheduling rights remain additive when a caller holds multiple roles.

`participantLearnerScope()` is applied to both the picker and creation: active, undeleted users in the authenticated tenant for admin/instructor, or the existing effective Group ∪ Department DIRECT ∪ ReportingLine DIRECT team for a manager (including manager+instructor). Single creation checks the assignment's learner against that scope and returns 404 for inaccessible assignments. Own-only bulk creation preflights all learners and the checklist and returns 404 before creating anything if any UUID is inaccessible; admin/manager bulk retains its existing per-recipient partial-success behavior. This does not introduce a new instructor team relation. Reads and scheduling use `sessionScope()`; conduct uses `observerActionScope()`; creating one's own session does not reveal another observer's sessions. Every creation appends a `created` session event with the authenticated actor. Single creation also writes `checklist_session.created` once per new session (not on idempotent replay); bulk creation retains `checklist_session.bulk_created`.

The PR 331 cross-tenant/IDOR matrix is exercised by `checklist-session-observer-create.database.spec.ts` using the real membership guard, controller and PostgreSQL, plus `cross-tenant-idor.audit.spec.ts`:

| Attempt | Expected result |
| --- | --- |
| Instructor creates a session with themselves as observer for an active tenant learner | Created; visible through `sessionScope()` and startable through `observerActionScope()`; actor audited |
| Instructor supplies another/foreign observer | 404; no session created |
| Instructor uses a foreign/nonexistent assignment or checklist | 404; no session created |
| Own-only bulk mixes allowed and foreign/deleted learners | 404; no assignment/session created |
| Another instructor reads the new session | 404 |
| Manager+instructor uses an assignment outside their effective team | 404; picker omits the learner |
| Learner/mentor calls creation or participant lookup | 403 from membership guard |
| Instructor calls PATCH, repeat or cancel | 403 from membership guard |

PR 349 extends that real-PostgreSQL matrix with action-specific checks:

| Attempt | Expected result |
| --- | --- |
| Manager+instructor reads a managed learner's session assigned to another observer | Allowed within effective team scope |
| Same caller starts, pauses, resumes, completes, submits feedback/context or captures location for it | 404 before any session/event/location write, even with an override reason |
| Same caller replays a cached transition for it | 404; cached response cannot bypass current action scope |
| Assigned observer replays the authorized transition | Original response; no duplicate transition/event |
| Manager+instructor conducts their own session or cancels a scheduled team session | Allowed; action and scheduling scopes stay distinct |
| Admin conducts another observer's session in their own tenant | Allowed; existing admin override is preserved |

Delete and participant message (PR 333: `DELETE /checklist-sessions/:id`, `POST /checklist-sessions/:id/message`) reuse `checklistSessionsManage` (admin/manager) with the parent `sessionScope()`; no new policy and no access for instructor or learner, so an observer cannot delete or message on a session even if they created it under `checklistSessionsCreateOwn`. A session outside the caller's tenant or team, or one already deleted, answers 404. Delete is rejected (400) once a session has left `scheduled`; the message is rejected (400) for a completed or cancelled session and throttled (429) at 3 per session per 10 minutes. The recipient is always the session's own employee, taken server-side, never from the request body.

`POST /checklist-sessions/:id/repeat` continues to require `checklistSessionsManage` and the existing parent `sessionScope()`. `GET /checklists?status=published` retains `checklistsRead` for the shared wizard's sheet picker.

Checklist folder colour and named access (PR 515): `GET /checklist-folders/share-candidates?search=` is `checklistsCreate`
(permission `checklist.author`) and returns at most 30 active staff of the caller's organization who hold a library role
(admin, manager, instructor, mentor). `POST`/`PATCH /checklist-folders` accept `color` and `sharedUserIds`; naming a learner,
an inactive user or a user of another organization answers 400. A named employee sees the folder and its sheets like staff
when the folder is open to staff, still with view-only rights; only the administrator and the creator see or change the list.

Checklist folder library (PR 407): `POST /checklist-folders/bulk` reuses `checklistsCreate` (admin, manager,
instructor, mentor). Each source and the move target obey the single-folder visibility/management rules: administrator
or creator manages, all ancestors must be visible; invisible, deleted and foreign sources yield `not_found`, visible
non-owned sources yield `forbidden`. Invalid/invisible targets answer 404, visible non-owned targets 403 before writes.
Creating a sheet, including either template flow, accepts only a target visible in the caller's tenant; visibility alone
is sufficient for sheet placement. Title search and folder paths preserve the existing folder visibility filter; author
and descendant counts reveal no hidden content. Learners gain no library access. No role policy is added or widened.

Evaluation scale library (PR 293: `GET/POST /checklist-scales`, `GET/PATCH /checklist-scales/:id`, `POST /checklist-scales/:id/archive`, `DELETE /checklist-scales/:id`; PR 343 adds `POST /checklist-scales/:id/copy`) reuses `checklistsRead` (list/get) and `checklistsCreate` (create/update/archive/delete) rather than adding new policies -- managing a reusable scale library is the same class of action as managing checklists/items themselves, which already use exactly these two policies. There is no row-level scoping beyond tenant (`organizationId`): a scale is a tenant-wide library resource, not owned by an individual manager's team. PR 343: `POST /checklist-scales/:id/copy` (`checklistsCreate`) creates an independent active copy (the way to change a default or archived scale); PR 369: `PATCH` also edits a scale used by assigned checklists (name up to 255 characters; the audit entry records the changed fields and how many checklists use it) -- started and finished sessions keep their snapshot, a session that has no answers yet takes the new levels when it is started; list/get responses carry `inUse` (used by an assigned checklist). PR 369б: each level carries `color` (`#RRGGBB`, validated by regex, upper-cased; unset = derived from the score share: best level green, zero red, otherwise orange) under the same `checklistsCreate` policy; the colour is frozen with the levels in the instance snapshot. PR 344: every organization has one protected default "Yes/No" scale (`isDefault`, created idempotently by the first `GET /checklist-scales`, text in that caller's language, partial unique index per organization); `PATCH`, `archive` and `DELETE` on it answer 400, `copy` is allowed and yields an ordinary scale. The list returns it first. PR 404 adds creator and distinct checklist-usage metadata to list/get; usage links are filtered through the existing private-folder visibility policy and exclude deleted sheets. Standalone management pages use the admin/manager shell, with read-only scale pages in instructor/mentor libraries. The API role policies are unchanged; no observer authoring permission used by the builder is revoked. PR 457: `POST /checklist-items/:id/apply-note-rule` (copy a criterion's explanation rule to the sheet's other criteria with the same scale) uses `checklistsCreate` plus the same per-sheet edit check as `PATCH /checklist-items/:id`; the scale's default explanation rule fields travel with the existing `POST/PATCH /checklist-scales` under `checklistsCreate`.

PR 405 answer sets reuse the scale library's server policies: `checklistsRead` for reads and `checklistsCreate` for
create/edit/copy/archive/delete (admin, manager, instructor, mentor), always tenant-scoped. Unlike the read-only
observer scale pages, instructor/mentor answer-set pages expose these existing writes. Only administrators receive
`usedByChecklists` names; counts remain available without revealing sheet names. Feedback schema editing follows
sheet edit access; learner views remain subject to the existing feedback-visibility mask. No new role or policy is added.


Observation-sheet builder additions (PR 296: `GET/POST /checklists/:checklistId/groups`, `PATCH /checklist-item-groups/:id`, `POST /checklist-item-groups/:id/copy`, plus `groupId`/`contextFields`/`defaultLocationCapturePolicy`/`preSessionVisibility` extending the existing checklist/item create/update routes) reuse `checklistsRead` (list groups) and `checklistsCreate` (create/update/copy groups, and every extended field) rather than adding new policies -- authoring a checklist's group structure and sheet-level settings is the same class of action as authoring its items, which already use exactly these two policies. There is no row-level scoping beyond tenant (`organizationId`) plus the existing checklist-ownership check every item route already performs (`assertValidGroup` additionally requires the group's `checklistId` to match the item's, so a group cannot be borrowed across checklists even by an otherwise-authorized caller).

Structured feedback (PR 297: `PATCH /checklist-sessions/:id/feedback`) reuses `checklistSessionsRunOwn` (all five system roles since PR 352, always limited to the assigned observer) rather than adding a new policy -- recording feedback during/after a session is the same class of action as running it, performed by the same assigned observer. Still gated by `observerActionScope()` at the row level (including manager+instructor: team read access cannot authorize feedback for another observer), and rejected (400) while the session is `scheduled` or `cancelled`, independent of role.

Session context values (PR 323: `PATCH /checklist-sessions/:id/context`) also reuse `checklistSessionsRunOwn` (all five system roles since PR 352, always limited to the assigned observer) plus `observerActionScope()`: filling the observation sheet's general information is part of conducting the assigned session, not a separate permission. Reads remain part of the normal session projection. For learner-only callers the values are masked by the tenant's existing `feedbackVisibility` rule until completion when it is `after_completion`; admin/manager/instructor readers with `checklistSessionsRead` see them whenever they can see the session.

Manager checklist analytics (PR 299: `GET /checklists/manager-analytics`) introduces a new policy, `checklistManagerAnalyticsRead` (admin/manager) — narrower than `checklistReviewWrite` (which also grants instructor/mentor), because this endpoint feeds the analytics dashboard (`/manager/checklists`, and `/admin/checklists/analytics` since PR 356), not the shared review queue; instructor/mentor have no use for tenant-wide employee analytics and were deliberately left out rather than reusing the broader policy. Row-level scope is `ChecklistReviewAccessService.participantLearnerScope()` (`{}` tenant-wide for admin, `OrganizationAccessScopeService.user()` effective-team for manager — the same helper `sessionScope()`/the participant lookup already use), applied to the employee lookup that seeds the aggregation, so a manager can only ever see analytics for users already in their effective Group ∪ Department DIRECT ∪ ReportingLine DIRECT scope.

PR 356 keeps `checklistManagerAnalyticsRead` and `participantLearnerScope()` unchanged for both
read and export (`table=managers`). Primary DIRECT/FUNCTIONAL manager associations are loaded
only through the already scoped employees and their current primary department. Names and filter
options can include a manager outside the caller's zone only when that manager has an employee
inside it; their out-of-zone employees/results are never aggregated. A manager UUID from another
tenant or outside the zone gives an empty table/export, with no name lookup. The `unassigned`
filter is the absence of either current primary manager type; it never broadens the employee scope.

Admin session report and auditable recalculate (PR 300: `POST /checklist-sessions/:id/recalculate`, `GET /checklist-sessions/:id/score-revisions`) introduces a new policy, `checklistScoreRecalculate` (admin-only), for the mutating recalculate action specifically -- it is deliberately narrower than every existing session policy (`checklistSessionsManage`/`checklistSessionsRunOwn`) because overwriting a `ChecklistInstance`'s stored score is a correction of another actor's (observer's) work product, not a scheduling or session-running action a manager or instructor should ever perform. The revision-history read (`GET .../score-revisions`) reuses `checklistSessionsRead` (all system roles) like every other session read, still gated by `sessionScope()` at the row level. The recalculate endpoint is additionally gated by `sessionScope()` (an admin recalculating a session outside their tenant gets a 404, same as every other session route) even though the role policy alone already restricts it to admin, who is unscoped by `sessionScope()`.

PR 352 replaces the role-bound conduct grant with `checklistSessionsRunOwn` for all five
system roles. `observerActionScope()` always pins `observerId` to the caller, including admin.
Start/pause/resume/complete, feedback, context, location capture and observer-unavailable writes
also check the actual assignment in the service; a broad read scope or cached transition cannot
bypass it. A non-observer receives 404 even when they can read a team/admin report. Administrator
location submission on someone else's behalf is no longer permitted; existing capture records
and audited administrator coordinate reads are unchanged.

`GET /checklist-sessions/to-conduct` and `GET /checklist-sessions/:id/conduct` use this same
own-only scope. Ordinary session reads retain admin tenant visibility and manager team visibility,
adding own observer assignments for every role; learner employee reads remain available separately.
Mentor session reads are own-observer only. Scheduling, cancellation, messaging, repeats and exports
use the independent `sessionManagementScope()` (admin tenant / manager team); assignment alone
never grants them, library access, review rights, score recalculation or analytics.

Existing instance detail and photo reads admit the assigned observer. Item answer/skip/photo writes
check the linked session's observer in the service for every role; mentor gains these operations
only on assigned observed instances. Reviewer and standalone-assignment rules remain separate.

PR 512: `POST .../items/:itemId/voice-notes` and `DELETE .../voice-notes/:noteId` also accept `checklistReviewWrite` roles, but only for the `reviewer_comment` place and only with reviewer access to the check (`ChecklistReviewAccessService`); the closing-text route `POST /checklist-instances/:instanceId/voice-notes` uses the roles of item answer writes plus the own-session roles. Reading recordings is unchanged (`checklistInstancesRead`), so the report player hears exactly what the report shows.

PR 509: voice recordings of a comment (`POST` and `DELETE .../voice-notes`) use the roles of item answer writes (`checklistItemResultsWrite` plus the own-session roles) and the same object rule as the answer photo; `GET .../voice-notes` and `.../file` use `checklistInstancesRead`. Only the author removes a recording; another employee's check is 403, another organization's 404. Guests use the pass key.

Dictation and voice settings (PR 511): `GET`/`PATCH /organizations/:id/voice` use `rolePolicies.voicePolicy` (`admin` only, own organization). `GET /checklists/input-policy` uses `checklistsRead` (the builder reads what the organization allows). `GET /checklist-instances/:instanceId/voice-settings` uses `checklistInstancesRead` with the object rule of the recordings list; guests use `GET /public/checklists/:token/passes/:instanceId/voice-settings` with the pass key. `dictationMode` and `voiceNotesMode` are written with the checklist's own create and update rights.
PR 406б: `POST /checklist-instances/:instanceId/finish` uses the same roles as item answer writes (`checklistItemResultsWrite`) and finishes a self-filled instance for its executor; privileged roles pass the reviewer access check. Observer sessions are not finished through it.
Stage 28.7: `GET` and `POST /checklist-instances/:instanceId/place` use the roles of item answer writes (`checklistItemResultsWrite`) and serve only the executor of an open self-filled check (anyone else is 404); `GET` also answers the assigned observer of a session with the site photo rule alone. `GET /employee-card/marks/:userId` is for any signed-in user and answers only to an `admin`, the manager of the person and the person themselves (otherwise 404).
PR 477: `GET /checklist-instances/:instanceId/transfer-candidates` and `POST /checklist-instances/:instanceId/transfer` use the roles of item answer writes (`checklistItemResultsWrite`: `admin`, `manager`, `instructor`, `learner`), but the object rule is narrower: the executor of the check, an `admin`, or a `manager` whose team scope (`ChecklistReviewAccessService.assertReviewerCanAccess`) contains the executor; an instructor or another learner is 403, a manager outside the team and another organization are 404. The recipient must be an active colleague of the executor's current department. `GET /checklist-instances/:instanceId/transfers` follows the access of `GET /checklist-instances/:id/events`; `GET /checklist-instances/transferred-from-me` (`checklistInstancesRead`) returns only the caller's own hand-overs.

Stage 28.11, checklists. `POST /checklist-instances/:instanceId/signature` uses the roles of item answer writes with the same object rule; guests use `POST /public/checklists/:token/passes/:instanceId/signature` with the pass key. `GET /checklist-tasks` and `POST /checklist-tasks/:taskId/done|review|photo`, `GET /checklist-tasks/:taskId/photo` use `checklistSessionsRunOwn`; the object rule is in the service: a task is seen by its assignee, by the person who ran the check, by a `manager` for the people of their team and by an `admin`; only the assignee reports it done and attaches a photo, only a reviewer (not the assignee, unless an `admin`) accepts or returns it. `GET`, `PUT` and `DELETE /checklists/:checklistId/schedule` use `checklistInstancesCreate` (`admin`, `manager`, `instructor`) with object access to the sheet; the recipients are checked by the rules of the bulk assignment (a `manager` only for the groups they manage), at saving and again at every run with the author's current roles.

PR 478: `GET /checklist-instances/:id/report` and `/report.pdf` use `checklistInstancesRead` with the access of `GET /checklist-instances/:id`: a learner only for their own check, `admin`, `manager` (inside the team scope), `instructor` and an assigned observer in their area; another organization and a deleted check are 404, a session instance and a guest pass are 400. The report has no points and no result until the check is completed; the executor sees points only when the sheet shows them to the employee. The PDF download is audited (`checklist_instance.report_pdf_downloaded`).

New creation (single/bulk/repeat) and reassignment reject employee = observer; existing rows are
not rewritten. Start/completion audit event names and actors are unchanged.

The owner's table of rights for the checklist module is `docs/product/future/CHECKLIST_ROLE_PERMISSIONS_TABLE.md` (PR 359): 22 actions by five fixed roles, each row "реализовано" or "план: PR N". Its machine-readable copy `checklist-role-permissions.table.ts` is pinned to the markdown table and to `rolePolicies` by `checklist-role-permissions.parity.spec.ts`: a row marked implemented fails the test when the policy roles drift from it, and a planned row fails once the code already matches it. Rows of the table are not duplicated here; this file keeps the policy semantics.

Session scheduling for instructor and mentor (PR 360) supersedes the narrower statements above about `checklistSessionsManage`: the policy is now admin/manager/instructor/mentor, and a new `checklistSessionsCreateAnyObserver` (admin/manager/mentor) says who may pick any observer when scheduling. The instructor still schedules only with themselves as the observer (`checklistSessionsCreateOwn`, `assertSessionCreationObserver()`), but may now reschedule, cancel, delete, repeat, message and export sessions of the whole organization; the mentor creates with any observer and manages the whole organization. `sessionScope()` and `sessionManagementScope()` are organization-wide for admin, instructor and mentor (the widest role wins for a combined role) and team-scoped for a manager who holds none of them; an employee still reads only their own sessions, masked by `feedbackVisibility`. Conducting stays `observerActionScope()` (assigned observer only). Tenant isolation is unchanged: every query still carries `organizationId`, so a session of another organization answers 404 for every role. Rows 4, 5, 8 and 9 of the rights table are "реализовано". The web interface (PR 360б) reuses the admin session list and report as `variant="observer"` in the instructor's and mentor's own layout: `/instructor/checklists/sessions/all` and `/mentor/sessions`, without the module settings and analytics links; `canAccessPath` keeps those routes to the instructor and the mentor, and every action is still enforced by the API.

Conducting (PR 361, row 6) needed no code change: since PR 352 `checklistSessionsRunOwn` covers all five roles and is always limited by `observerActionScope()` to the assigned observer, so the manager and the mentor conduct only sessions assigned to them and anyone else's session answers 404. Row 6 of the rights table was brought to this behaviour ("только назначенные ему сессии" for every role) and is "реализовано". Row 7 (geolocation) is "реализовано" too: the owner decided on 2026-10-28 that an admin may again record a capture for another observer's session. `POST /checklist-sessions/:id/location/:point` uses the broad session scope only for an admin, who must send `overrideReason`; the call writes a `location_override` session event and a `checklist_location.accessed` audit entry. Every other role stays pinned to its own sessions (404 otherwise).

Result colours (PR 369б): `PATCH /checklists/workplace-settings` also takes `resultColorLow`, `resultColorMid`, `resultColorHigh` (`#RRGGBB` or `null` = default) under the existing `checklistWorkplaceSettingsWrite` policy; `GET` returns the resolved `resultColors`. A write that leaves `lowThreshold` at or above `highPerformanceThreshold` answers 422, so the three result ranges never overlap. No new policy.

Access settings (PR 365): new policy `checklistAccessSettingsWrite: ['admin']` covers the module switch and the observer-eligibility fields of `PATCH /checklists/workplace-settings` (`moduleEnabled` since 2027-01-01, `observerEligibility`, `observerRoles`, `observerUserIds`). The route stays open to `checklistWorkplaceSettingsWrite` (admin, manager, instructor, mentor) for every other field; a request from a non-admin that would change an access field answers 403, while repeating the stored value is not a change. The observer roster names (`selectedObserverUsers`) of `GET /checklists/workplace-settings` go to the admin only. Row 15 of the rights table is "реализовано".

Free access (PR 366): new policy `checklistFreeAccessCreate: ['admin']`. `POST /checklists` with `accessMode: 'free'` and a `PATCH /checklists/:id` that changes `accessMode` in either direction answer 403 for manager, instructor and mentor; repeating the stored mode is not a change, and `POST /checklists/:id/copy` by a non-admin always makes an `assigned` copy. Start and fill (`checklistsStartFree`), analytics (`checklistManagerAnalyticsRead`, `GET /checklists/analytics`) and viewing a filled checklist (`GET /checklist-instances/:id`) keep their existing object scopes; rows 17-20 of the rights table are "реализовано".

Results and templates (PR 367): new policies `checklistResultsDelete: ['admin']` and `checklistTemplatesManage: ['admin']`. `DELETE /checklist-instances/:id/result` (body `{ reason }`), `POST /checklist-instances/:id/result/restore` and `GET /checklist-instances/deleted-results` are administrator-only; only a `completed` result can be deleted (409 otherwise), the instance and its session are soft-deleted together and restorable for 30 days. `POST|PATCH|DELETE /checklist-org-templates` is administrator-only; `GET /checklist-org-templates` and `POST /checklists/from-org-template` use `checklistsCreate`. Rows 21 and 22 of the rights table are "реализовано".

Employee analytics and exports (PR 363): `checklistManagerAnalyticsRead` is admin, manager, instructor and mentor for `GET /checklists/manager-analytics` and its export. The scope comes from `participantLearnerScope()`: a manager sees the own team only, the other three roles the whole organization; the export applies the same scope to the same builder and writes the `checklist_report.exported` audit entry with the actor. Rows 10 and 14 of the rights table are "реализовано".

Sheet analytics (PR 459): `GET /checklists/analytics/sheets` and `GET /checklists/analytics/overview` use `checklistManagerAnalyticsRead` (admin, manager, instructor, mentor). Sheets: an administrator sees all; the other roles only sheets they created or observe and sheets the checklist list shows them (no folder or a folder opened to staff); a sheet outside that set is left out of the answer, not refused. Employees: `participantLearnerScope()` as in the employee analytics. PR 518: `GET /checklists/analytics/employees` (employees of the viewer's scope for the employee filter) and `GET`/`PUT /checklists/analytics/filter-set` (the viewer's own filter set; `scope: "organization"` is written by an administrator only) use the same role list.

Public entry settings (PR 464): `GET /checklists/:id/public-access` uses `checklistsRead` (admin, manager, instructor, mentor: the state is visible, the token and the last editor only to an administrator); `PATCH /checklists/:id/public-access` and `POST /checklists/:id/public-access/reissue` use `checklistAccessSettingsWrite` (admin only, even when `allowEditByAll` is on; an instructor-creator gets 403).

Guest side of the link (PR 465): `/api/v1/public/checklists/:token/**` is explicitly `@PublicAccess()` (listed in `api-policy.audit.spec.ts`) except `POST /:token/start-signed-in`, which uses `checklistsStartFree` and the organization of the sheet. The token (192 bits) and, for pass operations, the pass key are the only credentials; they open one sheet and one pass and nothing else (other sheets, other guests' passes, any organization data answer 404). Guests never receive roles: the pass owner is an archived service user without memberships.

Sheet cut (PR 460): `GET /checklists/:id/analytics/items` uses `checklistManagerAnalyticsRead` with the same access rule and employee scope as PR 459; a sheet the viewer may not open answers 404 (not 403), so a closed sheet's existence is not revealed.

Analytics export (PR 463): `GET /checklists/analytics/export` uses `checklistManagerAnalyticsRead` and reads through the same operations as the screen, so it carries the same access rule (administrator all sheets, others own, observed and visible sheets), the same employee scope and the same 404 for a closed sheet; the audit entry holds counts and filter ids only.

Per-checklist edit access (PR 362в): `checklists.allow_edit_by_all` (default `true` for old rows, `false` for new ones). With the flag off only the creator and an admin pass `assertCanEdit()` on checklist, cover, criteria and group mutations; the flag itself is changed by the creator or an admin only. It narrows `checklistsCreate`, never widens it.

Checklist authoring, section settings and recalculation (PR 362): `checklistsRead` gained the mentor; `checklistsCreate`, `checklistWorkplaceSettingsWrite` and `checklistScoreRecalculate` are now admin, manager, instructor and mentor (settings read gained the mentor, and those four roles also get the observer roster names). Checklists are editable across the whole organization (owner question 3 is still open); a manager recalculates only sessions of the own team (`sessionScope()`). Rows 1, 2, 12 and 16 of the rights table are "реализовано". `checklistsCreate` also guards free-access creation (row 17), which PR 366 narrows again. The audit entries already existed: `checklist.created`/`updated`, `checklist_workplace_settings.updated` (previous and updated values) and `checklist_score_revision.created` (reason, formula).

Free-access checklists (PR 353: `GET /checklists/free`, `POST /checklists/:id/start`) introduce one policy, `checklistsStartFree` (admin/manager/instructor/mentor/learner -- every role), because starting a free checklist is something any user does for themselves. The grant is not a read of checklist structure: the catalog returns title, description and criteria count only, and the started instance is read afterwards through the existing instance policies with their ownership checks (`instance.userId === requester` for a learner). The subject is never supplied by the client: the service takes `userId` and `organizationId` from `currentUser`, so there is no other-user or cross-tenant start; a checklist of another tenant, a draft, a deleted one or one in `assigned` mode answers 404. Who may *create or switch* a checklist to `free` stays `checklistsCreate` (admin/instructor) until the owner's role table (`docs/product/future/CHECKLIST_ROLE_PERMISSIONS_TABLE.md`, PR 366) narrows it to admin.

PR 349 does not widen fixed role grants: instructor already has sheet authoring and scoped session/report reads; it does not gain general `reportsRead`, manager analytics, scheduling another observer or administrator recalculation. Individual permission sets were requested by the owner in DEC-CHKS-004; the separate [custom-role model plan](../archive/completed-plans/CUSTOM_ROLE_PERMISSIONS_PLAN.md) does not introduce runtime roles yet. The dated [access audit](../evidence/2026-10-27-checklist-access-pr349.md) records the current implementation and missing primary prototype checkmarks; it is not a verified replacement for that product matrix.

PR 351 makes observer eligibility configurable without adding a technical role or granting action policies. Settings writes remain admin-only; defaults select instructor/manager/admin, `any_user` admits any active tenant user, and `selected_users` admits only configured active tenant UUIDs. Both lookup and assignment/reassignment use this filter. Instructor own-only creation remains restricted to self even if other candidates are eligible. Existing assignments retain their access after an eligibility change; the filter must never be applied to session reads/conduct. PR 352 supplies separate own-session execution grants; selection alone grants no actions. Selected-person names in settings responses are admin-only.

The PostgreSQL IDOR matrix additionally verifies all three selection modes against creation, foreign/blocked/deleted IDs, empty selections, search/pagination, administrative settings mutation, admin-only roster projection, guarded reassignment and preserved existing conduct/time-only edits. Settings audit records before/after values scoped to the caller's organization.

For instructor ownership semantics see [`INSTRUCTOR_COURSE_OWNERSHIP.md`](./INSTRUCTOR_COURSE_OWNERSHIP.md).

## Mentor / curator / instructor terminology

The technical `mentor` role is distinct from `instructor`; legacy `curator` wording must not be interpreted as a second current technical role without owner evidence. See [`GLOSSARY.md`](./GLOSSARY.md) and [`../architecture/adr/ADR_CURATOR_ROLE.md`](../architecture/adr/ADR_CURATOR_ROLE.md).

The exact current permissions for any role must be read from the policy owner or generated RBAC view, not inferred from prose labels.

## Enforcement

Current API tests enforce policy completeness and positive/negative decisions. Relevant owners include:

- `apps/api/src/modules/auth/roles.ts`;
- `apps/api/src/modules/auth/roles.spec.ts`;
- API policy audit tests;
- object-scope guard/policy tests.

A new handler without access classification, a changed role policy, or changed scope semantics must update the owning tests. Human documentation should describe durable semantics; volatile membership tables belong to deterministic generation.

## Change rules

When authorization changes:

1. update the canonical code owner;
2. add/adjust allowed and forbidden tests;
3. regenerate/check derived RBAC docs;
4. review human contract semantics here if behavior changed;
5. verify frontend visibility only as UX consistency, not as enforcement evidence.

### Session change notification recipients (PR 345)

No new endpoint or role policy is introduced. Notification creation follows the authorized domain
mutation and uses server-derived session/assignment identities; notification list/read access stays
restricted to the signed-in recipient. `checklist-session-notifications.database.spec.ts` covers:

| Caller / attempted access | Expected result / notification effect |
| --- | --- |
| Own-tenant admin creates, changes or deletes an accessible session | Own-tenant employee/current observer; reassignment also previous observer; completion employee only |
| Foreign-tenant admin updates a known session UUID | 404; no notice/outbox write |
| Learner attempts a management PATCH | Membership guard 403; no notice |
| Manager deletes a session outside their effective team | 404; no notice |
| Bulk request includes a foreign learner | That recipient fails; no cross-tenant notice |
| Body injects `recipientId` into create | Strict schema rejects it; no notice |
| Employee and observer are the same user | One notice, not one per role |
| Former observer or deleted-session notification is opened | Own list link; no bypass of detail scope |

Recipients must be active and undeleted within the authenticated organization. Version conflicts,
keyed replay and transaction rollback cannot leave extra participant notices. A learner's direct
notification link uses the existing scoped detail read and does not grant access to another
employee's session or unmask feedback/results.

### Observer deactivation notices (PR 346)

No new role policy: `GET /users/{id}/status-impact` and the extended `PATCH /users/{id}/status`
both use `usersCreate` with the manager team scope. `checklist-observer-deactivation.database.spec.ts`
covers:

| Caller / attempted access | Expected result / notification effect |
| --- | --- |
| Admin deactivates an active observer with unfinished sessions | One notice per active admin of the same organization |
| Admin deactivates a user with no unfinished, or only completed or deleted, sessions | No notice |
| Same status repeated, or user activated | No new notice |
| Admin of another organization | Never a recipient; status or impact request for a foreign user is 404 |
| Manager outside the user's team | 404 from the existing team scope; no notice |
| Deactivated user is also an admin | Not notified about their own deactivation |


PR 364 adds `checklistSessionsImport` for admin, manager, instructor and mentor (owner table
row 13); learners cannot preview or import. Both multipart endpoints use the existing
`participantLearnerScope()`: manager's effective team, tenant scope otherwise (the existing
combined-role scope rules apply). Input email is resolved only through this scope, with no names
or IDs for unknown/foreign/out-of-zone users. Import repeats validation after preview and again
inside each row transaction. Existing creation rules remain: instructor is always the observer;
other schedulers select an eligible observer, and self-observation is skipped. Imports grant no
analytics rights; PR 363 owns analytics/export policies. The rights-table parity test marks row
13 implemented and database tests cover all four roles, learner denial and tenant/team limits.

Session report data (PR 370: `GET /checklist-sessions/:id/report`) reuses `checklistSessionsRead` (all system roles) with the parent `sessionScope()`; no new policy. It is the single server source of the detailed report (header, general information, summary, groups, criteria, feedback, geolocation) that the screen, PDF and XLSX of PR 371-373 reuse. Scores come from the existing snapshot/criteria calculation (`getScoreBreakdown`), so the total equals the sessions list and analytics. A session outside the tenant or team answers 404. For a learner-only caller the report follows `feedbackVisibility`: until completion under `after_completion` only the header is returned (`visible: false`, no summary, groups, criteria, feedback or captures). Geolocation uses the existing redaction rules (raw coordinates only for the assigned observer and admin). Level colours come from the snapshot, range colours from workplace settings, with ready fill and text colours for the light and dark themes (AA contrast is covered by tests).

Report PDF (PR 372): `GET /checklist-sessions/:id/report.pdf` uses `checklistSessionsRead` with `sessionScope()`, exactly like `GET /checklist-sessions/:id/report`; there is no wider or separate policy. A user outside the zone or tenant gets 404, a learner whose result is hidden gets a header-only file, and each download writes a `checklist_session.report_pdf_downloaded` audit entry.

Session summary export (PR 373: `GET /checklist-sessions/export/summary`) uses the **same**
`checklistSessionsRead` and `sessionScope()` as `GET /checklist-sessions/:id/report`: organization
for admin/instructor/mentor, manager team plus assigned-observer reads, employee own sessions
plus assigned-observer reads. All selected IDs must belong to the caller's tenant and scope;
a mixed valid/foreign selection fails entirely with 404 and writes no export audit. Hidden
learner results give 403; deleted sessions/results are excluded; only completed sessions export.
No new role/policy is introduced and the list/analytics export policies are unchanged. The
summary includes authorized report feedback/context but no raw coordinates, signed photo URLs
or email addresses. It returns data only after the durable `checklist_session.summary_exported`
audit records actor, IDs, requested format, locale and row count (never feedback/context text).
Database tests exercise all five roles, manager-team composition, assigned-observer exceptions,
learner feedback visibility, soft deletion and cross-tenant IDs. This implements the summary
format for report/analytics rights 9 and 14 without broadening their scope.

Longread lessons (PR 381): `GET/PUT /lessons/:id/longread` and `POST /lessons/:id/longread/chapters/:chapterId/duplicate` use `lessonsCreate` (admin/instructor) with `@CourseScope('param', 'id', 'lesson')`, i.e. exactly who may edit the lesson and in which course; a learner and a manager do not read the draft (403), a foreign organization or course is 404. `GET/PATCH /organizations/:id/features` use the new `organizationFeaturesRead` (admin/manager/instructor/learner, so every screen can decide what to show) and `organizationFeaturesWrite` (admin only), both with `OrganizationScope('param', 'id')`. With `longreadEnabled = false` all longread calls answer 404 regardless of role.

Longread versions (PR 382): publish-check, publish, unpublish, version list and restore use `lessonsCreate` (admin/instructor) with `@CourseScope('param', 'id', 'lesson')`, like the draft. `GET /lessons/:id/longread/published` uses `lessonsRead` (admin/manager/instructor/learner) with the same course scope and is the only longread read for a learner; it returns published content only and answers 404 (never 403) for the draft, an unpublished lesson, another organization or the flag being off, so existence is not leaked.

PR 383 adds the author editor in the existing admin/instructor lesson workflows. It reuses those draft endpoints and course
guards, including block labels/visibility; no role or scope is broadened. Clipboard recovery is an explicit author action
on their local draft. The editor has no learner entry point and writes neither progress nor publication state.


Longread reader/preview (PR 385): `PUT /lessons/:id/longread/position` uses `lessonsRead` plus the same course scope
as published reads; the actor and organization are session-derived. Both calls additionally require fresh learner
entitlement and a published/non-deleted course for learner-only actors, before pinning or returning any body.
Assignment revocation, a foreign tenant, hidden/unknown chapter, deleted course or disabled feature yield 404.
Sequential mode withholds locked chapter bodies and validates navigation on the server. The reader position takes identity from the authenticated session. An offline replay carries an account identifier that must match that session. `GET /lessons/:id/longread/preview` uses `lessonsCreate` plus the existing editing scope:
admin or assigned instructor only, never learner/manager. Draft preview does not create progress, attempts or
certificates and does not pin published versions. Existing roles and policies are unchanged.


Longread files (PR 386): creation, status, buffered/multipart upload, abort and draft-preview URLs use
`lessonsCreate` plus `CourseScope('param', 'id', 'lesson')` on every handler. `download` uses `lessonsRead` plus the
same scope and the published reader's fresh course entitlement/version projection. Merely knowing a file UUID
never grants access; hidden/locked chapter references are excluded. The organization flag and non-deleted parent
course/lesson are checked for all file calls. Ordinary material APIs reject version-owned files, preventing broader
material roles/scopes from bypassing this path or mutating immutable published assets. Preview does not write
learning records. No new role or permission policy is introduced.

Offline media (PR 602): `offline-content` under the lesson and standalone file routes uses `lessonsRead` and the `longread.read` catalog action. The lesson route uses the same course scope as the online download. The standalone route checks access to the published longread. Both require file membership in the reader's visible chapter or settings and the pinned version.

Longread media (PR 387): `POST /lessons/:id/longread/embed/resolve` uses `lessonsCreate` (admin/assigned instructor),
method-level `CourseScope('param', 'id', 'lesson')`, the document and organization feature checks. It normalizes
provider input without fetching remote content or writing learning records. New audio/video/poster file references
use the same upload/status/preview/download guards as PR 386, with strict media-kind ownership checks and the same
published/pinned projection for signing. Public direct HTTPS video references and approved external provider
frames are outside private-storage authorization; private files are never represented by stored public URLs.

Longread library (PR 637): `POST /longreads/:id/archive`, `POST /longreads/:id/restore` and `POST /longreads/:id/copy` use `lessonsCreate` and the catalog action `longread.edit`, and then require the author or an administrator (`assertAuthor`). Archiving hides the longread from the library tabs only; it changes no access of readers. The copy is made by the caller and belongs to them. `GET /longreads?scope=` keeps the existing visibility rules.

### Longread exercise scope (PR 389)

Question-bank read/write and exercise preview use `lessonsCreate` (admin or instructor), plus the existing instructor
course scope; the bank intentionally contains keys and is never learner-readable. Exercise state uses `lessonsRead`;
submit and finish use `assessmentAttemptsCreate`. Every learner operation rechecks lesson visibility, published/pinned
version, organization flag and current course entitlement before taking the user's progress lock. No new role or
permission is introduced. Component attempts are excluded from generic results and certificate eligibility; final
attempts retain existing own-result, instructor/course and manager/team access rules.

### Longread Continue and completion (PR 390)

`POST /lessons/:id/longread/completion` uses `lessonsRead` and the lesson course scope, like reader/position access.
The actor is always the authenticated user; payload cannot supply another user or progress values. Current course
entitlement and pinned publication are rechecked. Locked/hidden chapters and later Continue IDs cannot bypass earlier
requirements. All roles are refused direct longread lesson writes through `POST /progress`. Existing progress/report
read permissions and team/course filters apply to the server-written version/chapter summary. Author preview retains
`lessonsCreate` scope and performs no learning-record writes.

### Longread acceptance guard (PR 391)

`apps/e2e/tests/longread-acceptance.spec.ts` exercises the real HTTP guards and PostgreSQL: learners cannot read the draft, a foreign organization receives 404, and a disabled `longreadEnabled` hides the document. Publication rejects an unready attachment; invalid content and stale draft revisions do not modify the saved draft. The versioned learner result is checked after a second publication. The automated/owner acceptance boundary is documented in [LONGREAD_ACCEPTANCE.md](../quality/LONGREAD_ACCEPTANCE.md). No permissions are added by this test-only change.

### Content access of a reader (stage 28.19)

A learner, and a member of staff in the user portal, is refused drafts, courses narrowed away from them and library files of
closed folders on the direct routes too: `GET /lessons/:id`, `GET /courses/:courseId/lessons`, `GET /courses/:courseId/materials`,
`GET /materials/:id` and `/download`. The answer is `404` with `details[0].code = content_unavailable`, the same as for another
organization. The roles of the routes did not change. `POST /longreads/offline-check` (`lessonsRead`, catalog action
`longread.read`) names the saved longreads the person may no longer read. The decision table is in
[ADR_CONTENT_ACCESS.md](../architecture/adr/ADR_CONTENT_ACCESS.md).

### Longread reactions (stage 28.11)

`GET /longreads/:id/reactions`, `PUT /longreads/:id/reactions/:blockId` and the `lessons/:lessonId/longread/reactions` forms use reading
access only (catalog action `longread.read`): whoever may read the published longread may see the counts and press one emoji of their own.
No role is added or removed.

### Longread block comments (stage 28.11)

`GET`, `POST /longreads/:id/comments` and `PUT`, `DELETE /longreads/:id/comments/:commentId` are author routes (`longread.edit`): the roles and the object rights that open the draft, then the authoring check of the longread. Only the author of a comment or an administrator may delete it. Readers never receive comments. No role is added or removed.

### Saved longread blocks (stage 28.11)

`GET /longread-saved-blocks`, `DELETE /longread-saved-blocks/:savedId`, `POST /longreads/:id/saved-blocks` and `POST /longreads/:id/saved-blocks/:savedId` are author routes (`longread.edit`). The list is shared by the authors of the organization; keeping and inserting also need editing rights on the named longread. Only the author of a saved block or an administrator may delete it. No role is added or removed.

### Certificates of standalone longreads (stage 28.11)

No route or role is added. An instructor's certificate list, and access to one certificate, include longreads they created, co-author or use in a course they teach.

### Planned publishing of a longread (stage 28.11)

`GET`, `PUT`, `DELETE /longreads/:id/publish-schedule` use the same rights as publishing by hand (`longread.edit`) plus the authoring check. At the planned time the worker publishes on behalf of the person who chose it and checks their rights again. No role is added or removed.

### Longread picture library and picture bytes (stage 28.11)

`GET …/files?kind=image&scope=library` and `GET …/files/:fileId/content` (both the `longreads/:id` and the `lessons/:id/longread` forms)
are author routes (`longread.edit`). The library lists checked pictures of longreads in the organization; an instructor sees only those of
longreads they created, co-author or teach. The content route gives the bytes of a picture of that same longread only. No role changes.

### Longread assignment rules and catalog (PR 595)

The `longreadRulesManage` policy gives administrators and managers access to assignment rules and their history.
Administrators can manage rules across their organization. Managers manage the rules they created, target groups they manage
and departments where they are effective direct managers, and see history for their current team. Role-based rules created
by a manager apply to matching members of that team. The worker checks the creator's current team scope on each run.

The `longreadCatalogManage` policy gives administrators control of catalog settings for their organization. Catalog browsing
and enrollment use `lessonsRead` and require access to the publishing folder and each parent folder when a folder is set.
These management permissions are reserved for the built-in roles. All lookups are scoped to the signed-in organization.

## Course and user analytics (PR 473)

`GET /reports/course-analytics`, `GET /reports/course-analytics/courses/:courseId` and `GET /reports/course-analytics/users/:userId` are allowed for `admin`, `manager` and `instructor`. The object scope is narrower than the role: admin, the whole organization; manager, only users of their team (`OrganizationAccessScopeService`); instructor, only courses they teach (`CourseInstructor`). A course or user outside the scope answers 404 and discloses neither a title nor numbers.

`GET /reports/course-analytics/export` (PR 475) has the same roles (`admin`, `manager`, `instructor`) and the same object scope as the three reads it repeats; it adds the `course_report.exported` audit entry and refuses an unreadable course or user with 404 before anything is exported.

## Analysis of progress and the report library (stage 27.12)

`GET /reports/progress`, `GET /reports/analytics-overview` and `GET`/`PUT /reports/dashboards` use `analyticsRead` (`report.course.read` or `report.analytics.read`: `admin`, `manager`, `instructor`, `mentor`) and the object scope of the course analytics: administrator, the whole organization; manager, only their team; instructor and mentor, only courses they teach. Dashboards are the viewer's own. The report builder (`/reports/builder…`, stage 28.6) uses `courseAnalyticsRead` (`admin`, `manager`, `instructor`) with the same scope; a saved report is visible to its owner only.

Everything under `/reports/library/` is for the administrator only (`adminDashboardRead` plus an explicit role check in the controller), except `POST export` with `kind: progress`, which `reportsRead` also opens to a manager over their team: `GET templates`, `POST run`, `POST export`, `GET`/`POST saved`, `PATCH`/`DELETE saved/:id`, `GET`/`POST schedules`, `PATCH`/`DELETE schedules/:id`, `POST schedules/:id/run` and `GET history`. A saved view and a timetable are visible and changeable only by their owner. A timetable's recipients must belong to the organization and its mail address must be an active user of it; when the owner is no longer an active administrator the timetable is switched off instead of running with rights the owner has lost. Every file made writes a `ReportRun` row and a `report.exported` audit entry (kind, format, row count; never values); creating, changing and deleting a timetable write `report_schedule.created|updated|deleted`.


## Rights matrix «Роли и права» (stage 28.9)

`GET`/`PUT /role-rights`, `POST /role-rights/roles`, `PATCH /role-rights/roles/:id` and `GET /role-rights/users/:userId` use `customRolesManage` (`admin` only); a change is written to the audit log (`role_rights.updated`, with role, right and new value). The matrix has 30 rights (`packages/shared/src/role-rights.ts`) over the five built-in roles and the active custom roles. Only ticks that differ from the default are stored (`role_right_overrides`), so an organization without changes behaves exactly as `rolePolicies`.

`RolesGuard` applies the matrix to the routes listed in `apps/api/src/modules/auth/right-routes.ts`; any other route is decided by its policy alone. Rules: the administrator always keeps every right; a learner can only lose the rights a learner has by default; settings rights (`set.*`) cannot be given to another role. «Delete users» (archiving) belongs to the administrator alone by default, as `PATCH /users/:id/status` with `archived` always did; once given to another role it archives in that role's area, never an administrator, and restoring stays with the administrator. A right given to a role that lacks it works in the width of the role that has it by default: content rights as an instructor (own courses), people, assignments and results as a manager (only the departments the person manages). `GET /auth/me` returns `rights.granted` and `rights.revoked`, and the web hides or shows menu entries, pages and buttons accordingly.

Tests: `role-rights.spec.ts`, `right-changes.interceptor.spec.ts`, `roles.guard.spec.ts`, `rightPages.spec.tsx`.

## Password policy and changing your own password (PR 488)

`GET /organizations/:id/password-policy` is allowed for every authenticated role of that organization (the screens that set or change a password show the minimum length); `PATCH /organizations/:id/password-policy` is allowed for `admin` only and is written to the audit log (`organization.password_policy_updated`). `POST /auth/change-password` needs only an authenticated session: a user changes their own password after confirming the current one, never another person's; it grants no new object access. Custom roles (`customRolesEnabled`) cannot grant the policy write.

## Security policy and two-step sign-in (stage 27.19)

`GET /organizations/:id/security-policy` is allowed for every authenticated role of that organization (the sign-in screens need the idle term); `PATCH` and `GET /organizations/:id/login-events` and `POST /organizations/:id/sessions/revoke-all` are `admin` only (`rolePolicies.securityPolicyRead` / `securityPolicyWrite` / `loginProtection`) and audited. `POST /users/:id/two-factor/reset` uses the roles and scope of `POST /users/:id/reset-password` (`admin`; `manager` inside their team; custom roles through `user.reset-password`). The calls under `/auth/me/two-factor` and `/auth/login/2fa*` need only the caller's own session or a valid challenge token and touch only the caller's own factor. `GET /audit-log/export` has the same roles as `GET /audit-log`. Custom roles cannot grant the policy write.

## Sign-in protection (PR 493)

`GET` and `PATCH /organizations/:id/login-protection` (the limits of wrong passwords, counting window and lock time) are allowed for `admin` only (`rolePolicies.loginProtection`); a change is written to the audit log (`organization.login_protection_updated`). `GET /users/locked` and `POST /users/:id/unlock` use the same roles and scope as `POST /users/:id/reset-password` (`admin`, and `manager` inside their team; custom roles through `user.reset-password`); unlocking is audited (`user.login_unlocked`). The sign-in endpoint itself stays public and answers a locked account exactly like a wrong password. Custom roles cannot grant the limits.

## Own profile (PR 496)

`GET` and `PATCH /auth/me/profile`, `POST` and `DELETE /auth/me/photo` need only an authenticated session and act only on the caller's own record; there is no id in the path, so another person's profile cannot be addressed. `PATCH` is strict: a name, email, position, shift, status, role or any unknown field is `400`, never silently ignored. `GET /users/:id/photo` (`me` stands for the caller) answers the owner, and those holding the `user.read` roles (administrator: the whole organization; manager: own team); anyone else, a user of another organization and a user without a photo all get the same `404`. Every change is audited (`user.profile_updated` with field names only, `user.photo_changed`, `user.photo_removed`).

## Sign-in journal and devices (PR 494)

`GET /auth/me/sessions`, `DELETE /auth/me/sessions/:id` and `POST /auth/logout-all` need only an authenticated session and touch only the caller's own sessions; an id of another person's session answers `404`, never an object. `GET /users/:id/login-history`, `DELETE /users/:id/sessions/:sessionId` and `POST /users/:id/sessions/revoke` use the `user.reset-password` permission and the same object filters as `POST /users/:id/reset-password` (administrator: whole organization; manager: own team; department-limited registrar: their departments; custom roles through the catalog action). Ending someone's sessions is audited (`user.sessions_revoked`). The retention period of the journal is part of `login-protection` and stays admin-only.

## Custom user fields (PR 499)

`GET/POST /user-fields`, `PATCH /user-fields/:key`, `POST /user-fields/:key/archive|restore`, `PUT /user-fields/order` and `POST /user-fields/template` and `DELETE /user-fields/:key` are administrator-only (`403` for everyone else, also for a manager or a custom role: the definitions are never delegable). `GET /user-fields/visible` needs only a signed-in session and returns the fields the person may see on themselves, without rights lists; `GET /user-fields/for-users` needs `usersRead` and returns what a manager (or administrator) may see on others. Values travel as `customFields` in `POST /users`, `PATCH /users/:id` and import rows under the caller's own rights on the user (`user.create`, `user.update`, `user.import`), and in `PATCH /auth/me/profile` for the person themselves. Field rights: the administrator sees and edits every field; a manager and the person themselves see a field only when it lists `manager` or `self` in `visibleTo`, and edit it only when it is also in `editableBy`. A field the caller may not see answers like a field that does not exist (`400`, never in responses, search or filters); a visible field the caller may not edit answers `403`.

## Temporary password (PR 489)

`POST /users/bulk-actions` and `POST /users/bulk-actions/impact` (PR 497) use the `user.deactivate` permission (`admin`, `manager`, custom roles through the catalog action) and apply, per person, the same object filters as `PATCH /users/:id/status` (administrator: whole organization; manager: own team; delegated registrar: own department tree, never above `learner`); a person outside the scope is reported `notFound` in the batch, never disclosed. `archive` stays administrator-only (`403` for everyone else), `move` additionally needs the target department inside the caller's area. The caller never blocks or archives themselves, and nobody blocks or archives the last active administrator.

Sign-in by QR (PR 505): `POST /auth/qr/start` and `POST /auth/qr/status` are public and protected by the unguessable code and secret (hashed in the database) and by rate limits; `POST /auth/qr/inspect`, `/approve` and `/deny` need only an authenticated session, with CSRF, and act only for the caller. Confirming also needs the organization policy (`GET`/`PATCH /organizations/:id/qr-login`, `rolePolicies.qrLoginPolicy`, `admin` only): the channel on, every built-in role of the caller in the allowed list (default: learner, mentor, instructor), no custom role, and a session that did not itself come from a QR. Custom roles cannot grant the policy or widen who may use the channel.

QR badge (PR 506): issuing, revoking, the state and the PIN reset (`POST /users/badges`, `GET`/`DELETE /users/:id/badge`, `POST /users/:id/badge/pin-reset`) use `user.invitation.manage` (`rolePolicies.badgesManage`: `admin`, `manager`) with the object filters of the invitation routes; the policy (`GET`/`PATCH /organizations/:id/badge`, `rolePolicies.badgePolicy`) is `admin` only. `POST /auth/badge/login` is public and protected by the unguessable token (hashed), the PIN, the per-badge lock and the rate limit. A badge opens a kiosk session, and `AuthGuard` closes every route outside the allowlist in `apps/api/src/modules/auth/kiosk-routes.ts` with `403` (`details[0].code = KIOSK_SESSION_RESTRICTED`) whatever the roles or custom roles of the person are: only the person's own assigned work (learner dashboard, assignments, checklist instances and sessions to conduct, tests, courses and lessons to read, progress) stays open; reports, other people's data, settings, the profile, sessions, password, QR confirmation and the badge routes of `/auth` are closed. A badge works only for people whose built-in roles are all `learner`, `mentor` or `instructor` and who hold no custom role, so a management role or a custom role cannot be widened through a badge.

Employee card (PR 507): `POST /employee-card/open|checked|photo` and `GET /employee-card/views` are open to any signed-in user (`AuthenticatedAccess`); what the response shows is decided in `apps/api/src/modules/employee-card/employee-card.ts` (self, administrator and the manager's team scope see detail; others see the organization's blocks; an outside inspector sees only their ticked fields). The policy and inspector routes (`/employee-card/policy/:organizationId`, `/employee-card/inspectors`) are `admin` only. `POST /employee-card/anonymous-scan` is public and rate-limited. An outside inspector's session is limited by `AuthGuard` through `apps/api/src/modules/auth/inspector-routes.ts` to `POST /employee-card/open|photo|checked`; everything else is `403` (`INSPECTOR_SESSION_RESTRICTED`).

Telegram delivery (PR 503): `GET /users/telegram-delivery`, `GET /users/:id/deliveries` and `POST /users/:id/telegram/invitation` use `user.invitation.manage` with the object filters of the invitation routes; `POST /users/:id/telegram/temporary-password` uses `user.reset-password` with the filters of `POST /users/:id/temporary-password` (never for oneself). Turning the channel on is `telegramDeliveryEnabled` in organization features (administrator). `POST /telegram/webhook` is `@PublicAccess` and protected by the webhook secret header, not by a session.

Links (PR 572): `POST /users/:id/links` (`user.invitation.manage` roles: administrator and manager, on the people the caller can reach for a temporary password) sends the install link or, with `sessionId`, the link to one check (only to its observer) by e-mail or Telegram. It creates no secret.

`POST /users/:id/temporary-password` uses the `user.reset-password` permission and the same object filters as `POST /users/{id}/reset-password` (administrator: whole organization; manager: own team; delegated registrar: own department tree, never above `learner`); the caller cannot issue one for themselves. `POST /users` with `temporaryPassword: true` follows the existing `user.create` rules. While `mustChangePassword` is set, `AuthGuard` refuses every guarded route with `403 PASSWORD_CHANGE_REQUIRED` whatever the role; custom roles do not change this.


### Library folders (PR 581)

`/library-folders` routes are open to `assignments.create` roles, and the service decides by scope: folders of
courses are managed by administrators only, folders of assignments by administrators and managers. Instructors
and learners do not manage folders. A learner still sees an assigned course through the assignment. Per-folder
access by role is not part of this PR (see PR 575–576).

### Material library (PR 582)

`/material-library` routes and the connect routes use the material edit roles (administrator, instructor). Only an
administrator creates a library material and manages `material` folders. An instructor can connect a library material
to their own courses and see it through that connection, but cannot edit it, and cannot connect a material that belongs
to another course. Learners read connected materials through the course as before; the download rules are unchanged.

### Assessment folders (PR 524)

All `/assessment-folders` routes require `assessment.author`. Authors work with
their organization's shared tree. Course-scoped instructors see counts for
assigned courses and can move or delete only tests in those courses. Deleting
a folder that contains active tests outside the instructor's scope is forbidden,
including its deletion preview.

### Manual review of short answers

The author may read and grade pending answers for their own tests. A custom
role with the `assessment.answer.review` organization grant may read and grade
answers across the organization. Managers can read pending answers only for
their team. To grade a team member's answer, a manager must also be the test
author or hold the review grant. The same scope applies to list, detail and
write requests. `POST /assessment-reviews/:id/return` (send an answer back for rework, stage 27.11) uses the same policy and the catalog action `assessment.answer.review`; a test inside a longread cannot be returned.

**What's new (PR 603, stage 28.10).** `rolePolicies.changelogRead` is `['admin','manager','instructor','mentor']`: `GET /changelog` and the page `/admin/whats-new` are open to the staff, as in the reference; a learner gets 403. It is outside the catalog of the seven areas (listed in `permission-catalog.audit.spec.ts` with the reason) and cannot be delegated through a custom role.

Start-page backgrounds (PR 617): `POST` and `DELETE /organizations/:id/start-backgrounds/:page` and `PATCH /organizations/:id/start-backgrounds` use `themeSettingsWrite` with `OrganizationScope('param', 'id')`, the same rights as the theme settings (administrator of that organization only). `GET /organizations/start-pages?organization=` is the one public read: it takes no session, gives only picture addresses and the dimming, and answers the same empty shape for an unknown organization.

Longread picture list (PR 635): `GET /lessons/:id/longread/files?kind=image` and `GET /longreads/:id/files?kind=image` use `lessonsCreate` (admin/instructor) and the `longread.edit` catalog action, like upload; the lesson route keeps the course scope, the entity route checks authorship first. A learner gets 403 (checked in `scripts/longread-files-smoke.mjs`).

Longread file delete: `DELETE /lessons/:id/longread/files/:fileId` and `DELETE /longreads/:id/files/:fileId` use `lessonsCreate` (admin/instructor) and the `longread.edit` catalog action, like upload. A file that is part of a saved version answers 409; any other file of the longread, also one stuck in the check, is removed with its stored object.

Stage 27.6: `GET /courses/:id/prerequisites`, `GET /courses/:id/lock` use `course.read`, `PUT /courses/:id/prerequisites` uses `course.edit` (same course scope as editing a course); `POST /certificates/expiry-sweep` is admin and manager only.

Stage 28.3: `GET /lessons/board` uses `lesson.read.all` like `GET /lessons` (the list now takes `q`, `courseId`, `status`, `type`, `folderId`); `GET /material-library/summary` uses `material.edit` like the library list; `GET /courses?stats=1` keeps the course read policy and only adds the counters. `POST /certificates/expiry-reminders`, `POST /certificates/:id/reassign` and `POST /certificates/:id/revoke` are admin and manager only (the last two with the course scope of the certificate); `GET /certificates` is open to the roles that already read certificates, and a learner sees only their own. A project record of a material (`refType = material`) and the folder colour use the existing project roles (`editor`, `owner`).

Stage 28.5: `PATCH /assignments/{id}/progress` uses `assignmentsCreate` (admin, manager, instructor) with the course scope of the assignment and the manager team scope. `POST /work-submissions` and `GET /work-submissions/mine` use `workSubmit` (every role, own work only); `GET /work-submissions`, `POST /work-submissions/{id}/accept|return` use `workReview`, with the reviewer scope of the service (administrator and mentor: organization, instructor: own courses, manager: own team); `GET /work-submissions/{id}/file` is for the author and for a reviewer in scope. `assessmentsRead` and `assessmentAttemptsRead` gained the mentor (read only); `assessmentAttemptResultsRead` did not change. `GET /certificates?view=staff` gives a staff member the certificates of their area (instructor: courses they teach, mentor: organization); without `view` a non-administrator, non-manager still gets only their own.

User portal (plan 28.12): a request with `X-LMS-Portal: learner` from a person who has the `admin`, `manager`, `instructor` or `mentor` role is checked as a `learner` request (own courses, tests, assignments and certificates), also when the person has no `learner` membership. Custom roles and rights of «Роли и права» are not applied to it, so it can show less than the person's roles allow, never the data of other people. `GET /assessments/:assessmentId/my-attempts` has the read policy of a test and returns the caller's own attempts only.

View only as a colleague (stage 27.7): `POST /auth/view-as/start` and `POST /auth/view-as/end` need an authenticated session; the service itself allows only the built-in `admin` role (a custom role, kiosk, inspector or view-only session gets 403). With `x-view-as` the guard replaces the current user by the person and lets only `GET`/`HEAD` through, so every role check sees the colleague's rights, not the administrator's.

## Administrator home and BI export (stage 27.13)

`GET /reports/admin-home`, `GET /reports/system-status`, `GET /reports/shell-counters` (stage 28.1: the red numbers and the storage strip of the sidebar; `report.admin.dashboard.read`, the organization of the administrator only), `GET /reports/bi/export/:dataset` and `GET`/`POST /reports/bi/access…` are for the administrator only (`adminDashboardRead` plus an explicit role check in the controller). `GET /reports/bi/summary` uses `biSummaryRead` (see «Menus of the other roles» below).

`GET /bi/export/:dataset` is public for the router (`@PublicAccess()`) and is guarded by the read-only key of the organization (`Authorization: Bearer lmsbi_…`, only its SHA-256 is stored): a missing, wrong or switched-off key gives 401; the key reads the four data sets of its own organization and nothing else.

## Projects of «Учебные материалы» (stage 27.14)

The routes of `/material-projects…` that change something (and `trash`, `candidates`) use `coursesCreate` (administrator and instructor); the reads (the lists, one project and its records) use `materialProjectsRead` (administrator, manager, instructor, mentor). They are not in the permission catalog (they are listed as outside it in `permission-catalog.audit.spec.ts`): the role inside a project decides, and the service checks it. `owner` manages members, access for the organization, the name and deleting; `editor` adds, renames, moves and deletes records; `assigner` and `viewer` only read; a person who is not a member sees nothing unless the project is open to the organization («просмотр»), and an administrator who is not a member sees such a project as a reader. Another organization gets 404.

## Workplace QR codes and the check map (stage 27.18)

`POST /workplaces`, `PATCH/DELETE /workplaces/:id`, `PUT /workplaces/geo-rules` use `workplacesManage` (admin); `GET /workplaces` uses `workplacesRead` (admin, manager, instructor, mentor; stage 28.7); `GET /workplaces/geo-map` and `GET /workplaces/geo-rules` use `checklistManagerAnalyticsRead` (admin, manager, instructor, mentor), where a viewer who is not the administrator sees only the checklists they may open in the checklist analytics and a manager only their team (stage 28.6). All work inside the caller's organization; the map returns exact coordinates, so every read that returns points is written to the audit log (`checklist_location.accessed`). `GET /workplaces/resolve/:token` uses `workplacesResolve` (every signed-in role) and answers only for a workplace of the caller's organization. The routes are listed as outside the permission catalog in `permission-catalog.audit.spec.ts` and are covered by [the database spec](../../apps/api/src/integration/workplaces.database.spec.ts).

## Access to an object, notes and history (stage 27.15)

`GET /object-access/candidates` and `GET` and `PUT /object-access/:type/:id` use `coursesCreate` (administrator and instructor); `GET` and `POST /object-comments`, `DELETE /object-comments/:id` and `GET /object-history/:type/:id` use `courseAnalyticsRead` (administrator, manager, instructor) and also need the level `view` on the object (a comment is deleted by its author or an administrator). They are not in the permission catalog (listed as outside it in `permission-catalog.audit.spec.ts`): the level inside the object decides, and the service checks it. Where an object is narrowed to chosen people (`mode = selected`), the routes that open or change a course (and its lessons), a longread, a checklist, a test (and the attempts at it, learners included) or a department (and the department tree) also answer for the level of the person: no entry gives 404, `view` on a change gives 403; the lists of these objects drop the ones the person may not open.

Covers of library cards (stage 27.16): `GET /object-covers?type=` uses `coursesCreate` and `assessmentAttemptsRead` (administrator, manager, instructor can see the card colour and icon) and `PUT /object-covers/:type/:id` uses `coursesCreate` (administrator, instructor) and needs the level `edit` on the object; the type is `longread`, `assessment` or `checklist` (a course keeps its own cover). Both are outside the permission catalog like the rest of `object-access`.

Longread library analytics (stage 27.16): `GET /longread-analytics/overview` and the dashboards routes `GET`, `POST /longread-analytics/dashboards`, `PATCH`, `DELETE /longread-analytics/dashboards/:id` use `lessonsCreate` and `usersUpdate` (administrator, manager, instructor) and the catalog actions `longread.edit` or `user.update`. An administrator and a manager see every longread (the manager only the people of the team); an instructor sees the longreads they wrote, co-authored or teach in a course. A dashboard belongs to its author and is never shown to anybody else; at most 10 per person, the last one cannot be deleted.

## Watching a test attempt (stage 28.11)

`POST /attempts/:id/question` (the clock of a question starts when the server shows it) and `POST /attempts/:id/page-leave` (leaving the tab is counted) need `assessment.attempt.start`, the same action as taking the test, and touch only the caller's own unfinished attempt; a foreign or finished attempt answers 404. Controller `AssessmentAttemptWatchController`; the routes of attempts are listed in `permission-route-map.attempts.ts`, which `permission-route-map.ts` includes. No role gained or lost a right.

## Appearance, AI helper and helper choice (stage 27.20)

`POST /ai/ask` uses the new policy `aiAsk` (administrator, manager, instructor, mentor, learner): the route is open to every signed-in role and the organization narrows it in `AI settings → profile.roles` (administrators always pass); it always works inside the caller's organization and only reads titles of that organization's courses and materials. `GET/PUT /ai/settings` and `GET /ai/usage` stay administrator-only. `PATCH /auth/me/preferences` is authentication-only (the caller's own row, read from the access token). The appearance (`/organizations/:id/theme`) keeps its administrator-only write policy.

## Account spaces (stage 27.21)

`GET /account/spaces` uses `accountSpacesRead` and `POST/PATCH /account/spaces…`, `POST/DELETE /account/spaces/:id/admins…`, `POST /account/spaces/:id/archive|restore` use `accountSpacesManage` (both administrator). Past the policy the service lets only the account owner through and refuses view-as, kiosk and inspector sessions; every query is limited to organizations of the caller's own account. `POST /auth/switch-organization` is an authenticated-access route (the person is read from the token, CSRF is checked) and is covered by [the database spec](../../apps/api/src/integration/account-spaces.database.spec.ts). The routes are listed as outside the permission catalog in `permission-catalog.audit.spec.ts`.

People and course covers (stage 28.4): `GET /employee-card/people/:userId` uses `employeeCardRead` (admin, manager, instructor, mentor; the manager's reach is cut to their own zone by the service). `POST` and `DELETE /courses/:id/cover` use `coursesCreate`, `GET /courses/:id/cover/file` uses `coursesRead`; an instructor changes only a course they own. `GET /users` and the bulk filter accept `role`, `departmentId` and `groupId` under the existing `usersRead` policy.

## Menus of the other roles (stages 28.2–28.4, owner decision 2026-12-26)

The manager, the instructor and the mentor have the pages of «Главное», «Обучение», «Люди» (dashboard, unified dashboard, courses, lessons, materials, material projects, certificates, users, employee card, team) and «Бейдж и QR», as in the reference. The instructor and the mentor see other people's names, e-mail addresses and phones; they add, change and remove nobody.

- `usersRead` (`GET /users`, `GET /users/:id`, `GET /user-fields/for-users`, the photo of a person): admin, manager, instructor, mentor.
- `employeeCardRead` (`GET /employee-card/people/:userId`) and `teamSummaryView` (`GET /manager/team-summary`, catalog action `report.team.view`): admin, manager, instructor, mentor. `POST /manager/overdue-reminders` stays with `managerTeamSummaryRead` (admin, manager).
- `biSummaryRead` (`GET /reports/bi/summary`, catalog action `report.bi.read`): admin, manager, instructor, mentor. It returns totals and completion by department, no people; a manager counts their own team. The files and the key of a BI tool stay with the administrator.
- `lessonsBoardRead` (`GET /lessons`, `GET /lessons/board`, catalog action `lesson.board.read`): admin, manager, instructor, mentor. An instructor gets the lessons of their own courses; a course narrowed to chosen people stays hidden from the others. `lessonsReadAll` is unchanged (admin).
- `coursesRead`, `lessonsRead`, `courseMaterialsRead`, `certificatesRead` now include the mentor. A mentor and an instructor still get only their own certificates from `GET /certificates`.
- `materialLibraryRead` (`GET /material-library`, its summary, `GET /materials/:id/usage`, catalog action `material.library.read`): admin, manager, instructor, mentor. Materials of a course narrowed to chosen people are left out of the list for the others.
- `GET /open-materials` and its `/:id/download` (plan 28.12, owner decision «Все, кроме закрытых») use `courseMaterialsRead` / `material.read`: every role, the learner included, gets all non-archived library materials except those in folders closed to them and those that live only in courses closed to them.
- `materialProjectsRead`: the reads of the material projects; the role inside a project still decides what is seen.

The start page `/admin` shows a manager, an instructor and a mentor their own start page; their other `/admin/…` pages are limited to the list above (a manager also keeps the pages they had, except those the reference gives only to the administrator).

## Rights and protection (plan 28.17)

- Confirmation of identity: routes marked `@RequiresConfirmation` answer `403` with `details[0].code = CONFIRMATION_REQUIRED` when the session was neither started nor confirmed in the last 10 minutes. The role and object checks run first, so a person without the right is refused as before. `GET`/`POST /auth/confirm` need only an authenticated session and concern only the caller's own session; five wrong answers in 10 minutes give `429`. It covers granting and revoking rights and roles, creating and importing people with a role above learner, suspending and archiving, password and second-factor resets, ending other people's sessions, and the exports that contain personal data.
- Personal data: `GET /users/:id/data-export`, `POST /users/:id/anonymize`, `GET`/`PUT /users/:id/access-term` use `rolePolicies.usersPersonalData` (`admin` only, own organization; a custom role cannot grant it). Anonymizing refuses the caller, an account owner and a person who is still active; an access term cannot be set for the caller or an account owner and lasts at most 30 days.
- `POST /organizations` is allowed only to the account owner (a `403` for every other administrator, and for view-as, kiosk and inspector sessions); the new organization belongs to the caller's account.
- `POST /organizations/register` answers `403` unless the installation sets `PUBLIC_ORGANIZATION_REGISTRATION=open`.
- The manager's site menu and pages do not include writing longreads (`/admin/longreads`, which the server refuses to a manager); the longread analytics page stays.
- Two-organization isolation is checked for every route by [the sweep](../../apps/api/src/integration/organization-isolation-sweep.database.spec.ts); the database additionally refuses rows that join records of different organizations (`20261231102000_tenant_guard`).

## Background jobs and file comparison (stage 28.20)

`GET /background-jobs`, `POST /background-jobs/:source/:id/retry`, `DELETE /background-jobs/:source/:id`, `GET /background-jobs/storage` and `POST /background-jobs/storage/cleanup` use `rolePolicies.backgroundJobs`, which is the administrator only. They are outside the custom-role catalog. Everything is limited to the organization of the session; passes that belong to no organization are visible to every administrator, without their data. The cleanup deletes stored files, so it asks for a fresh confirmation of identity and is written to the audit log.

