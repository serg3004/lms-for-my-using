# API Contracts

> **Статус:** `CURRENT` human semantics / invariants.
>
> **API surface authority:** runtime OpenAPI + controllers. This file is not a complete route inventory.

## Current API authority

- Base path: `/api/v1`.
- Runtime OpenAPI JSON: `/api/v1/api-json`.
- Swagger UI: `/api/v1/docs`.
- Legacy `/api/v1/openapi` is deprecated and is not current authority.
- Generated API navigation: [`../generated/API_INDEX.md`](../generated/API_INDEX.md).

For a concrete endpoint, verify current runtime OpenAPI/controller metadata. Do not add a manually maintained route list here.

## Authentication/session semantics

- Access tokens are JWTs and may be supplied through supported cookie/bearer flows.
- Refresh tokens are backed by server-side session state and rotate.
- Logout revokes the current session; logout-all revokes all sessions for the current user.
- Password-reset request/confirm is implemented; delivery-provider availability is a separate live/config concern.
- `DELETE /memberships/{id}` removes one built-in role of a user (administrator only, 204; 409 for the last administrator or the caller's own administrator role; audit `membership.revoked`).
- The password-reset request takes the same `organizationId` as sign-in (organization ID or its short name); an unknown name is answered `{ accepted: true }` like an unknown email.

- Email invitation (PR 487): `POST /users` without `password` creates the user as `invited` with an unusable random password and a one-time invitation (7 days, only its SHA-256 hash is stored; earlier unused ones are revoked). The mail is written in the invited person's `locale` (ru/en/kk/zh) and carries `${FRONTEND_URL}/invitation?token=`. The response adds `invitation: { delivered, expiresAt, inviteUrl? }`; `inviteUrl` is returned once only when mail is not configured or sending failed. Sign-in stays closed (`invited`) until the public `POST /auth/invitation/accept` `{ token, password }` (same strong-password rule as the reset) sets the password and activates the user; an unknown, used, revoked or expired link, or a user who is no longer `invited`, all answer `400`. Audit: `user.invited`, `user.invitation.accepted`. A request with `password` keeps the previous behaviour; bulk and import still require a password.
- Activation without email (PR 501): `POST /users` (and an import row) may omit `email`: the person then needs an employee number in `customFields.employee_number` and exactly one way in, `activateByIdentity: true` (status `invited`, no invitation, the person sets their own password) or `temporaryPassword: true` (PR 489). The stored address is a placeholder `<uuid>@no-email.invalid`; nothing is ever mailed to it. Import rows use the optional column "Активация по табельному номеру" (`activateByIdentity`). Public `POST /auth/activate` `{ organizationId, employeeNumber, lastName, firstName, middleName? , password }` activates an `invited` user who was allowed it; every mismatch answers `400 Data not found`, the password policy is checked only after the data match (`201 { accepted: true }`; audit `user.identity_activated`, no password). `POST /auth/login` also accepts `{ organizationId, employeeNumber, lastName, password }`: the number and last name select the account, the password decides; failures answer like a wrong email sign-in, a wrong last name counts as a wrong password, and the lock of PR 493 applies. Both routes are rate limited per organization + number and per address like sign-in.
- Activation QR (PR 504). Public `POST /auth/activate/qr` accepts `{ kind: "personal" | "shared", token }` and returns `{ organizationId, organizationName }`. An invalid link or an expired personal link returns `400`, with detail code `ACTIVATION_QR_INVALID` or `ACTIVATION_QR_EXPIRED`. Send the same object as `qr` in the identity activation request. A personal link applies to its invited employee and is consumed atomically with a successful activation. Shared links supply the organization and use the existing identity activation eligibility rule. Both still require the full name and employee number. The QR value goes in the browser URL fragment and POST body. Inspection and activation are limited by IP and code.
- QR management uses `POST /users/activation-qr/personal` with `{ userIds }` (1–20 IDs, deduplicated) and returns `{ items, skipped }`. Each item contains `userId`, the card name fields, `employeeNumber`, `expiresAt`, and the one-time-issued `token`. `DELETE /users/{id}/activation-qr` revokes the personal code. Administrators can fetch or rotate a shared code with `GET /users/activation-qr/shared` or `POST /users/activation-qr/shared`; pass the optional `departmentId` in the query or POST body. GET returns `{ token: null }` until the first issuance. Rotation makes the previous shared code invalid.
- Pending invitations (PR 491): `GET /users/invitations?page=&pageSize=` lists current `invited` users with name, email, last issuance (`sentAt`), cumulative `sendCount`, `expiresAt`, and computed status (`pending`, `expired`, `revoked`, `unsent`). The list never contains links or token hashes. The administrator sees the organization; a manager sees their team.
- `POST /users/{id}/invitation/resend` rotates the link and returns `{ delivered, expiresAt, inviteUrl? }` as for the first invitation. A user can receive a new link once per minute (429 during cooldown); the previous links are revoked even when delivery requires handing over the new link. `POST /users/invitations/resend` accepts `{ userIds }` (1–20 IDs, deduplicated) and returns `{ items }` with a `userId` and a per-user status `sent`, `notFound`, `rateLimited`, or `failed`; `sent` includes the same delivery result as a single resend.
- `POST /users/{id}/invitation/revoke` revokes unused links and leaves the user as `invited`. `POST /users/{id}/invitation/extend` adds seven days to a live link's expiry (409 when the latest link is expired, revoked, or missing). Both return `{ expiresAt }` with null on revoke. Missing, out-of-scope, and no-longer-invited users return 404. The audit records `user.invitation.resent`, `user.invitation.revoked`, and `user.invitation.extended` without tokens or links.
- Password policy (PR 488): one server policy for every place a password is set (create, bulk, import, invitation, reset, change): minimum length per organization (5–20, default 10, `GET/PATCH /organizations/:id/password-policy` `{ minLength, historyCount }`; read for every role, write admin only; audit `organization.password_policy_updated`), letters and digits, not the email/its local part or the name, not in a local list of common passwords, not the current or the last `historyCount` (0–10, default 3) previous passwords. A failure is `400 VALIDATION_ERROR` with `details[{ field: 'password', code }]`, where `code` is `too_short:N` (N = minimum), `too_long`, `no_letter`, `no_digit`, `contains_email`, `contains_name`, `common` or `reused`. `POST /auth/change-password` `{ currentPassword, newPassword }` (authenticated, CSRF, rate-limited by IP): a wrong current password is `401 AUTH_INVALID_CREDENTIALS`; on success the other sessions are revoked, the current one stays, the audit entry `user.password_changed` is written and a "password changed" mail goes to the user's `locale` (best effort).
- Sign-in by QR confirmed on a phone (PR 505): `POST /auth/qr/start` (public, limited per address) returns `{ code, pollToken, expiresAt }` (the request lives 2 minutes); the device draws `<site>/qr-login#<code>` as a QR (the code goes after `#`, never into a server log) and keeps `pollToken` to itself. `POST /auth/qr/status` `{ pollToken }` (public; the secret is in the body, never in a URL) answers `{ status: 'pending' | 'denied' | 'expired' }`, or, once the phone confirmed, `{ status: 'approved', accessToken, user, csrfToken }` with the cookies of the new session, once; a second ask, a wrong or old secret answer `expired`. A signed-in phone calls `POST /auth/qr/inspect` `{ code }` (device label, shortened address, time; a wrong, old or decided code is `404`), then `POST /auth/qr/approve` or `POST /auth/qr/deny`. `approve` is `403 QR_LOGIN_NOT_ALLOWED` when the organization switched the channel off, the account must change its password, is locked or inactive, holds a role the administrator did not allow or any custom role, or the phone's own session came from a QR. Only SHA-256 hashes of the code and the secret are stored. The session by QR has `viaQr`, ends at the term chosen by the administrator (1–24 hours, default 8) and is never extended by refresh. The sign-in is written to the journal as `qr`, audit `user.qr_login_approved|denied`, and the person gets a notice by mail without a code or a link.  `GET` and `PATCH /organizations/:id/qr-login` `{ enabled, sessionHours, roles }` (administrator; audit `organization.qr_login_updated`); default: off, 8 hours, `learner`, `mentor`, `instructor`.
- QR badge of an employee (PR 506): `POST /users/badges` `{ userIds }` (1–20 IDs; `user.invitation.manage` roles and object scope, `Cache-Control: no-store`) issues a badge to each active person who holds only the `learner`, `mentor` or `instructor` roles and no custom role, revokes their previous badge and returns `{ items, skipped }`; each item carries the one-time `token` (32 random bytes, base64url) and the first `pin` (4 digits), shown this once; only SHA-256 of the token and an scrypt hash of the PIN are stored, and neither appears in the audit. The badge is printed as `<site>/badge#<token>`. `GET /users/:id/badge` returns the latest badge state (never a token), `DELETE /users/:id/badge` revokes it, `POST /users/:id/badge/pin-reset` returns a new PIN once and lifts a lock. `POST /auth/badge/login` `{ token, pin? }` (public, rate-limited by address): without a PIN it answers `{ status: 'pinRequired' }` (also for a token nobody knows); with the right PIN, or with the token alone when the organization does not ask for a PIN, it answers `{ status: 'ok', accessToken, user, csrfToken }` with the cookies of a kiosk session; every refusal (unknown or revoked badge, wrong or locked PIN, a person who may no longer carry a badge) is the same `401`. Wrong PINs are counted per badge and lock it for the organization's lock time (`GET/PATCH /organizations/:id/login-protection`); the journal records `badge`, `failed` or `locked`. A kiosk session is shown as `user.kiosk: true` in `/auth/login`-style answers and `/auth/me`; it ends after `idleMinutes` without use (refresh renews it only by that time) and never lasts more than 8 hours, and a call that hands in work (finish of a checklist instance or session, submit of a test attempt) shortens it to two minutes without renewal. `GET/PATCH /organizations/:id/badge` `{ pinRequired, idleMinutes }` (administrator; PIN on by default, idle 15–120 minutes, default 30; audit `organization.badge_policy_updated`). The employee's own side (a normal session only): `GET /auth/me/badge` (`{ badge: { issuedAt, lastUsedAt } | null, pinRequired }`), `PUT /auth/me/badge/pin` `{ pin }` (4–6 digits) and `POST /auth/me/badge/lost`, which revokes the badge and its kiosk sessions at once and puts a `badge_lost` notification to every administrator. Audit `user.badge_issued|revoked|lost|pin_reset|pin_changed|locked`.
- Employee card by badge scan (PR 507): `POST /employee-card/open` `{ token }` (the badge token of PR 506; any signed-in user of the same organization, `Cache-Control: no-store`, rate-limited) answers `{ level: self|admin|manager|peer|inspector, detail, blocks, subject, clearance?, courses?, certificates?, checklists? }`. Detail (email, phone, due dates, checklist percentage and result) only for the person, an administrator or a manager of the person's team; others get the blocks in `GET|PATCH /employee-card/policy/:organizationId` (administrator; `{ blocks }` of `courses|certificates|checklists|clearance`, audit `organization.employee_card_updated`); an outside inspector gets only the fields and blocks ticked for them. Clearance is `ok` when no course assignment or checklist is overdue and no certificate is revoked; inspectors get only `{ ok }`. A revoked or unknown badge and a badge of another organization answer `404`. `POST /employee-card/checked` `{ token }` records the check (audit `user.card_checked`), `POST /employee-card/photo` `{ token }` returns the photo, and `GET /employee-card/views` lists the last 50 views of the caller's own card; every view by someone else is audited as `user.card_viewed`. `POST /employee-card/anonymous-scan` `{ token }` is public and rate-limited: a known active badge gets a `BadgeScanLog` row and 5 scans in 10 minutes notify the administrators once (`badge_scan_series`); the answer is always `{ recorded: true }`. Outside inspectors (administrator): `GET|POST /employee-card/inspectors` `{ email, firstName, lastName, visible, accessUntil }` (term in the future, at most 90 days; the person is invited like a learner and gets an `ExternalInspector` row) and `DELETE /employee-card/inspectors/:userId` (audit `user.inspector_revoked`). `/auth/me` carries `inspector: { visible, accessUntil }` for them, and `AuthGuard` closes every route except `POST /employee-card/open|photo|checked` with `403` (`INSPECTOR_SESSION_RESTRICTED`); a revoked or expired inspector is `401`.
- Telegram delivery (PR 503): `GET /users/telegram-delivery` returns `{ configured, enabled, botUsername }`; `GET /users/:id/deliveries` returns `{ linked, linkedAt, items }` (the last five sends: `kind`, `status`, `errorCode`, `createdAt`, never the text). `POST /users/:id/telegram/invitation` (an invited person) and `POST /users/:id/telegram/temporary-password` (an active person other than the caller) answer `{ status: 'sent' }`, `{ status: 'failed', reason }` or, when the person has not pressed Start in the bot, `{ status: 'awaiting_start', botLink, expiresAt }`; the invitation link or the password is created and sent only after Start and appears nowhere in the answer, the log or the audit. `409` when the bot is not configured, the organization channel (`telegramDeliveryEnabled` in `/organizations/:id/features`) is off or the status does not fit; `429` for a repeat within a minute or after the daily limit (`TELEGRAM_DAILY_LIMIT`, default 300). `POST /telegram/webhook` is public but answers `403` without the `X-Telegram-Bot-Api-Secret-Token` secret and `200` to every valid call with the same answer for a wrong or old code. Audit `user.telegram_linked|sent|failed|awaiting_start`.
- Links by e-mail or Telegram (PR 572): `POST /users/:id/links` with `{ channel: 'email' | 'telegram', sessionId? }` sends the link to the public install page (`/install`, no sign-in, no organization data) or, with `sessionId`, the link `/instructor/checklists/sessions/:id` of a check whose observer is that person (`404` otherwise); opening a check still needs the sign-in and its rights, and after the sign-in the router returns the person to the requested page (only same-site paths). Answers `{ status: 'sent' }`, `{ status: 'failed', reason }` or, for an install link to a person who has not pressed Start in the bot, `{ status: 'awaiting_start', botLink, expiresAt }` (a check link needs a connected Telegram, otherwise `409`). `409` when e-mail or Telegram is not set up, the person has no mailbox or the status does not fit; `429` for a repeat within a minute per person, channel and kind. The text carries only a link and the first name, in the language of the person (`ru`, `en`, `kk`, `zh`). Audit `user.link_sent|link_failed` (e-mail) and `user.telegram_*` (Telegram).
- Temporary password (PR 489): `POST /users/:id/temporary-password` (same roles and object scope as `POST /users/:id/reset-password`; an active user other than the caller) and `POST /users` with `temporaryPassword: true` (no `password`) return `{ temporaryPassword, expiresAt }` once (`/users` returns it under `temporaryPassword` beside the created user). The server generates it (12+ characters, letters and digits, the organization's policy), stores only its hash, ends all the user's sessions and unused reset links, sets `mustChangePassword` and a 7-day term. It works for one sign-in (later attempts and an expired one answer like a wrong password, `401 AUTH_INVALID_CREDENTIALS`); `user.mustChangePassword` in `/auth/login` and `/auth/me` is `true` until `POST /auth/change-password`, a reset link or an invitation sets their own password; meanwhile every guarded API answers `403 PASSWORD_CHANGE_REQUIRED`, only `/auth/*` (me, logout, change-password) stays open. Audit `user.temporary_password_issued` never carries the password.
- Sign-in protection (PR 493): after `maxFailures` wrong passwords of an existing account inside `windowMinutes`, the account is locked for `lockMinutes` (`User.loginLockedUntil`; defaults 5 / 15 / 15, ranges 3–20 / 1–120 / 1–1440). While the lock runs even the correct password is refused with the same `401 AUTH_INVALID_CREDENTIALS` as a wrong password or an unknown email, so the answer never reveals that the account exists or is locked; wrong passwords of unknown emails are not counted. The first lock writes the audit entry `user.login_locked` (no password, no address) and sends the person a mail in their `locale` (best effort); a correct password outside a lock clears the counter. `GET/PATCH /organizations/:id/login-protection` `{ maxFailures, windowMinutes, lockMinutes, logRetentionDays }` (the last one since PR 494) (admin only; audit `organization.login_protection_updated`; new limits apply from the next attempt). `GET /users/locked` lists accounts locked now in the caller's scope (same roles and scope as `POST /users/:id/reset-password`), `POST /users/:id/unlock` lifts the lock and forgets the failed attempts (audit `user.login_unlocked`). A temporary password or a completed password reset also lifts the lock. Setting a user to `suspended` (or `archived`) ends all of that user's sessions in the same transaction; changing or resetting a password already did. Counters older than 24 hours are removed by `pnpm --filter @lms/api session:cleanup -- --execute` together with expired sessions. Metric `lms_auth_login_protection_total{event=locked|blocked|unlocked}` carries no account labels.
- Own profile (PR 496): `GET /auth/me/profile` → `{ phone, locale, timezone, aboutMe, hasPhoto, version }`. `PATCH /auth/me/profile` takes `{ version, phone?, locale?, timezone?, aboutMe? }` (strict: any other field is `400`; `phone` is digits with an optional leading `+`, spaces, brackets and hyphens, 5–25 characters, empty or `null` clears it; `timezone` an IANA name; `aboutMe` up to 500 characters, control characters removed, empty or `null` clears it) and answers the new profile. `version` must equal the stored `profileVersion`; an outdated one, or the loser of two simultaneous saves, is `409` and nothing is written. A request that changes nothing writes nothing. Audit `user.profile_updated` carries the changed field names only. `POST /auth/me/photo` (multipart field `file`; JPEG, PNG or WebP, up to 1 MB, content checked against the declared type, then re-encoded with sharp: orientation applied, EXIF dropped, full image up to 1024 px and a 128×128 thumbnail, both WebP) replaces the photo and answers the profile, `DELETE /auth/me/photo` removes it (audit `user.photo_changed`, `user.photo_removed`). `GET /users/:id/photo[?size=thumb]` (`me` allowed) streams the image (`size=thumb` the 128 px one, the full image when no thumbnail exists) with `Cache-Control: private, no-cache` and an `ETag` equal to `<profile version>-<size>` (`304` when unchanged); the storage keys never leave the server. The screen is one common `/profile` for every signed-in role; `/learn/profile` redirects to it.
- Sign-in journal and devices (PR 494): every sign-in of an existing account is written to `login_events` with `outcome` `success`, `failed` (wrong password), `blocked` (refused during a lock) or `locked` (the wrong password that set the lock), the device label and a cut address; unknown emails are not logged. A session keeps `deviceLabel` ("Chrome · Windows", made from the User-Agent), `ipMasked` (IPv4 `203.0.x.x`, IPv6 first three groups) and `lastActiveAt` (set at sign-in and at every token refresh, so it is exact to about 15 minutes); the raw User-Agent and the full address are never stored and no location is derived. `GET /auth/me/sessions` lists the caller's open sessions (`current: true` marks the one that asks), `DELETE /auth/me/sessions/:id` ends another own session (another person's or the current one is `404`), `POST /auth/logout-all` signs out everywhere. For an administrator or a manager inside their scope (same roles and scope as `POST /users/:id/reset-password`): `GET /users/:id/login-history` → `{ events (last 50), sessions }`, `DELETE /users/:id/sessions/:sessionId`, `POST /users/:id/sessions/revoke` (audit `user.sessions_revoked` with the count). Retention: `login-protection` also carries `logRetentionDays` (90–3650, default 90, optional in `PATCH` and then unchanged; below 90 is `400`); `pnpm --filter @lms/api session:cleanup -- --execute` removes events older than each organization's period.

Historical descriptions of stateless-only logout or an intentional password-reset `503` do not override current auth code.

## Tenant and authorization semantics

- Authenticated requests operate within current organization context.
- Role policies are owned by `apps/api/src/modules/auth/roles.ts`; object-level guards/access policies provide additional enforcement.
- The current role set is owned by Prisma/shared role definitions, not this document.
- Human RBAC semantics: [`API_RBAC_MATRIX.md`](./API_RBAC_MATRIX.md).
- Generated current policy view: [`../generated/RBAC.md`](../generated/RBAC.md).

## Error contract

Canonical API errors use the shared runtime response/error layer. Current stable code/types are authoritative for fields and codes.

Representative shape:

```json
{
  "statusCode": 400,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Validation failed"
  },
  "path": "/api/v1/example",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

Do not document additional fields as guaranteed unless the current shared/runtime contract contains them.

Validation uses zod 4. The machine-readable `details[].code` keeps the names published before the migration (`invalid_string`, `invalid_enum_value`, `invalid_literal`, `too_small`, `too_big`, `invalid_type`, `unrecognized_keys`); the filter maps the zod 4 names back and a test guards it. Texts in `details[].message` come from zod and may change with its releases, so clients must rely on `code` and `field`. Id fields accept any 8-4-4-4-12 hex id (`z.guid()`), as before. Update (`PATCH`) schemas must not invent values: zod 4 applies `.default()` inside `.partial()`, so defaulted fields are re-declared without a default and a test checks that every exported `update*` schema parses an empty body to nothing.

## List-query evolution

Pagination/filter/sort behavior is endpoint-specific until code proves a shared runtime response contract. Existing response shapes must not change silently.

When changing a list endpoint:

- use runtime validation;
- keep queries organization-scoped;
- allowlist sortable/filterable fields;
- update backend tests, runtime OpenAPI and affected frontend client in the same PR;
- update this document only for human semantics/invariants.

Adding an optional query filter (e.g. a `search` term) to an existing paginated list
endpoint's own allowlisted fields is not itself a human-semantics/invariant change and
does not require an edit here, as long as authorization/tenant-scoping is unchanged.
Runtime OpenAPI and [`../generated/API_INDEX.md`](../generated/API_INDEX.md) remain the
route-shape authority.

## Organization structure import and history

An organization-structure CSV preview never mutates domain data. A successful preview stores
the exact normalized validated payload server-side and returns a random opaque token whose
SHA-256 digest, tenant, actor, kind, mode, 30-minute expiry, and consumption state are persisted.
Commit applies only that snapshot in a Serializable transaction, revalidates it against current
state, and atomically claims the token. Tokens are single-use and cannot cross actors or tenants.
Neither raw CSV nor the token is written to organization-structure events. A Department import row
naming an archived department as its parent is rejected at preview time; a Membership import row
importing a new PRIMARY membership closes the user's existing current primary membership (in any
department) and records that closure as its own `department_membership.closed` event, distinct
from the `department_membership.created` event for the new row.

`GET /org-structure/counts` returns the section counts for the organization-structure tabs:
`{ departments, positions, positionCourses, groups, historyEvents }`. Each is a `count()` over the
caller's own tenant only; departments, positions and PositionCourses count `status = active`, groups
count `status = active` and not deleted, and `historyEvents` counts every `OrgStructureEvent` of the
tenant. No rows are loaded.

Archiving a Department is non-destructive and is rejected while it has active children, current
memberships, current local managers, or active Department assignments. Archiving a Position is
rejected while a current membership or active PositionCourse uses it. Restore does not reactivate
relations or learning targets.

## Organization external references (HRIS/SCIM readiness)

`OrgExternalReference` maps a tenant's internal `DEPARTMENT`/`DEPARTMENT_TYPE`/`POSITION` to an
identifier in an external system (`sourceSystem`). The internal UUID stays the sole canonical
primary key everywhere else; no domain table has a foreign key to this one, and no domain lookup
resolves through an external id implicitly -- a caller must call `GET
/org-external-references/resolve` explicitly. `sourceSystem` is normalized to a lowercase slug
(1-64 chars); `externalId` is case-exact (1-255 chars) and never normalized. `POST
/org-external-references` is create-only: a duplicate (organization, sourceSystem, entityType,
externalId) is always a 409, even when it targets the same entity, so a mapping is never remapped
silently -- remapping requires an explicit `DELETE` first. One internal entity may hold mappings
from multiple source systems at once. Archiving the mapped entity never deletes the mapping, and
resolving a mapping never reactivates an archived entity; `resolve` reports the target's current
status for the caller to act on. This PR ships the domain model and resolution service only --
no SCIM endpoint, HRIS polling, webhook sync, or background reconciliation exists.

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
[`API_RBAC_MATRIX.md`](./API_RBAC_MATRIX.md), "Role policy vs object scope").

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
  [`DEC-CHKS-002`](../status/OPEN_DECISIONS.md#dec-chks-002--workplace-training-session-data-retention-policy)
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
[`ADR_CHECKLIST_SESSION_OVERLAY.md`](../architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md), and the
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

## Product scope vs implementation

Implementation existence does not determine MVP disposition. Product boundaries live in [`../product/MVP_SCOPE_LOCK.md`](../product/MVP_SCOPE_LOCK.md); unresolved owner/business decisions live in [`../status/OPEN_DECISIONS.md`](../status/OPEN_DECISIONS.md).

Do not use retired mixed trackers as a current source for implementation or scope.

## Live/deployment statements

Production provider/deployment/protection state is live evidence, not API contract. Dated evidence explains what was observed at a specific time/SHA/environment and must not be promoted to permanent current truth.

## Contract change rules

- Public path/request/response changes require runtime OpenAPI/tests/client/docs review in the same logical PR.
- New request bodies use the repository's current runtime validation approach.
- Database-backed contract changes follow Prisma/migration compatibility rules.
- Authorization changes update policy/guard tests and human RBAC semantics.
- Never manually copy the complete runtime route surface into this file.

## Related docs

- [`../README.md`](../README.md)
- [`API_RBAC_MATRIX.md`](./API_RBAC_MATRIX.md)
- [`AUTH_SESSION_STORE_DESIGN.md`](./AUTH_SESSION_STORE_DESIGN.md)
- [`../product/MVP_SCOPE_LOCK.md`](../product/MVP_SCOPE_LOCK.md)
- [`../runbooks/RELEASE_GATE.md`](../runbooks/RELEASE_GATE.md)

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

## Longread lessons: model, draft API and organization flag (PR 381)

A longread is a `Lesson` with `type = 'longread'` whose content lives in three tables:
`LongreadDocument` (one per lesson: `draftRevision`, `schemaVersion`, reader `settings`), `LongreadChapter`
(`order`, `title`, stable `anchor`, `hidden`) and `LongreadBlock` (`order`, `type`, `schemaVersion`, JSON `content`).
Lesson rows stay light; nothing is stored in `lessons` itself.

**Flag.** `Organization.longreadEnabled` (default `false`) is read and changed through
`GET/PATCH /organizations/:id/features` (`{ "longreadEnabled": boolean }`; read: every role of the organization,
write: admin only, audit `organization.features_updated` when the value changes). While the flag is off,
creating a lesson with `type: "longread"` and every `/lessons/:id/longread*` call answer 404, `GET /lessons/:id`
for a longread answers 404, and longread lessons are left out of lesson lists; all other lesson types behave as before.
Existing longread data is kept when the flag is switched off.

**Custom roles switch (PR 480).** The same endpoints carry `Organization.customRolesEnabled` (default `false`):
`GET` returns `{ "longreadEnabled": boolean, "customRolesEnabled": boolean }`; `PATCH` accepts `customRolesEnabled`
as an optional boolean beside `longreadEnabled` (admin only, audit `organization.features_updated` with a summary
for each value that changed). While the switch is off the effective rights of every user are the built-in role
policies only; stored custom roles and assignments change nothing.

**Custom roles API (PR 484).** Administrator of the organization only (others `403`); every role, user and grant is
looked up inside the caller's organization, so another organization's ids answer `404`.
- `GET /custom-roles[?state=active|archived]` lists roles with `permissions`, `version`, `state` and `userCount`;
  `GET /custom-roles/{id}` returns one.
- `POST /custom-roles` `{ name, description?, permissions?: [{ action, scope }], basedOnRoleId? }` creates a role;
  `basedOnRoleId` ("create based on") copies the description and grants of a role of the same organization, explicit
  `permissions` win. Duplicate name in the organization: `409`.
- `PATCH /custom-roles/{id}` `{ version, name?, description?, permissions? }` changes the role in one step; `permissions`
  replaces the whole set. A stale `version` (or an archived role) answers `409`.
- `POST /custom-roles/{id}/archive` `{ version }` archives the role: its assignments stop working from the next request,
  the history stays. An archived role cannot be assigned (`422`).
- `GET /custom-roles/{id}/assignments`, `PUT /custom-roles/{id}/assignments/{userId}` (assign, idempotent),
  `DELETE /custom-roles/{id}/assignments/{userId}` (`204`, `404` when not assigned). The user must be a member of the
  organization.
- `GET /custom-roles/users/{userId}/permissions` (administrator) and `GET /me/permissions` (any signed-in user, for
  display only) return `{ customRolesEnabled, customRoles: [{ id, name }], permissions: [{ action, builtIn, scopes }] }`.
  The decision is always made again on the server.
A grant set is checked on every save with the shared catalog: unknown action, action that is not delegable, scope the
action does not allow and a missing dependency answer `422` with `problems`. Audit actions: `custom_role.created`
(with `basedOn`), `custom_role.updated` (`added` and `removed` grants, `renamedFrom`), `custom_role.archived`,
`custom_role.assigned`, `custom_role.revoked` (user as target, `roleId`), each with the acting administrator.

**Lessons.** `POST /courses/:courseId/lessons` with `type: "longread"` creates the lesson, its document and one empty
chapter in one transaction. The type cannot be changed to or from `longread` (`PATCH /lessons/:id` answers 400).

**Draft API** (roles and course scope are those of lesson editing: `lessonsCreate`, `@CourseScope('param','id','lesson')`;
a learner gets 403, a foreign organization or foreign course 404):

| Call | Purpose |
|---|---|
| `GET /lessons/:id/longread` | Whole draft: `revision`, `schemaVersion`, `settings`, chapters with blocks (`known: false` marks a block type this server does not know). |
| `PUT /lessons/:id/longread` | Atomic save of the whole draft (autosave): `{ revision, settings?, chapters: [{ id?, title, hidden, blocks: [{ id?, type, schemaVersion, content, settings? }] }] }`. Chapters and blocks without `id` are created, omitted ones are deleted, order is the array order. Returns the saved draft with `revision + 1`. |
| `POST /lessons/:id/longread/chapters/:chapterId/duplicate` | `{ revision }`; deep copy of the chapter right after the original, with new block ids, new ids inside the content and a new anchor. Returns the draft. |

**Optimistic revision.** `revision` must equal the stored `draftRevision`. The check is a single atomic
`UPDATE ... WHERE draft_revision = :revision`, so of two concurrent saves of the same revision exactly one wins; the other
answers `409` with `{ message, currentRevision }` and changes nothing. A `chapter.id` or `block.id` that does not belong to
this longread is `400`.

**Blocks.** The server registry validates known types (`paragraph`, `heading` 1-3, `list` up to 3 levels without level jumps,
`quote`, `note`, `divider`, `code`) with strict zod schemas: unknown keys are rejected, a link must be `http(s)://`, `mailto:`
or an in-document `#anchor` (no `javascript:`/`data:`), a block is at most 100 KB, a chapter at most 1000 blocks, a document at
most 200 chapters and 5000 blocks. A block of an unknown type is stored and returned unchanged (only "JSON object up to 100 KB"
is checked), so an older server never destroys content written by a newer one. Composite types and image/attachment schemas are specified in the PR 384/386 sections below;
audio/video and question types remain PR 387-389.

**Block appearance (PR 586).** An optional strict block-level `settings` object is accepted and returned by draft endpoints for course and standalone longreads. It follows the block through duplication, preview, publication, restoration and exchange. With the field absent, existing clients retain the stored value on update and existing blocks have their previous appearance. Send `{}` to clear the settings. Allowed fields are `background` (`surface`, `muted`, `accent`), `backgroundOpacity` (integer from 0 to 100), `paddingTop` and `paddingBottom` (`small`, `medium`, `large`), `border`, `rounded`, `shadow` (booleans), `align` (`start`, `center`, `end`), `width` (`narrow`, `normal`, `full`) and, from PR 588, the animation fields `effect` (`none`, `fade`, `up`, `left`, `right`), `speed` (`slow`, `normal`, `fast`) and `delay` (integer 0 to 5, tenths of a second).

**Image descriptions (PR 586).** Image blocks and covers accept an optional `decorative` boolean. The reader renders a decorative image with empty alternative text. Both publish endpoints and their pre-checks return a `warnings` array. A visible image with a file, blank `alt` and no decorative flag yields `{ code: "missing_image_description", chapter?, chapterIndex?, blockIndex? }`. Indices are zero-based draft positions. A chapter cover omits `blockIndex`, and the document cover omits both indices. Warnings do not affect `ok` on pre-check or prevent publication.

**Audit.** `longread.updated` (target: the lesson) is written at most once per lesson per 5 minutes per API process, because
autosave is frequent; `organization.features_updated` for the flag.

### Longread chapter/text editor (PR 383)

The existing draft API additionally returns block `title` (nullable author label, at most 200 characters) and `hidden`
(boolean, default false). Both are optional on `PUT`: omission preserves an existing block's metadata; new blocks default
to no label and visible. Chapter duplication copies both fields. PR 382 snapshots and restore also retain them;
restoring a legacy snapshot without those fields defaults to unnamed/visible blocks, leaving the historical snapshot untouched.
A document whose visible chapters contain only hidden blocks is not publishable. Retained blocks are moved before deleted chapters are
removed, so moving a block out of a chapter and deleting its source in one save does not cascade-delete it.

Authors open the lazily loaded TipTap editor from lessons or course forms at `/admin/lessons/:id/longread` or
`/instructor/lessons/:id/longread`. Existing course editing scope and the organization flag apply; no new menu or role.
In the admin UI, `/admin/lessons` retains its localized Activity label (RU: «Задание»). Administrators can change the
same organization-wide longread flag on that page, the Courses list, or inside a course. The setting reports loading,
save failures and retry; it is not offered to non-admins. Course titles link to the course builder; once the flag is
enabled, «Добавить лонгрид» opens the existing lesson dialog with the longread type selected, then navigates to its
draft editor. Existing longread lessons retain their editor link. Changing the setting refreshes the course's lesson
list without discarding unsaved course fields. Localized or short lesson titles receive an ASCII fallback identifier
when they cannot form a valid readable slug; the user-facing title is preserved.
Chapter and block creation, labels, ordering (buttons or Alt+Up/Down), visibility, duplication, confirmed deletion and
undo/redo are local draft operations until the atomic save. At least one named chapter is kept. Copying creates new
server identifiers; renaming/reordering retained chapters keeps their anchors. Restoring deleted content with undo
creates new identifiers if deletion has already been saved.

The editor uses the seven existing block schemas: formatted text, H1–H3, quote/attribution, note/style, divider, code/language
and lists up to three levels. Rich clipboard input is converted to plain text, with active HTML elements removed; URLs
use the same allowlist as the server. Only typed text runs are serialized, never editor HTML. Code and literal markup
are inert text. Unsupported block types/versions are retained as opaque data and are not rendered as HTML or edited.
Reader and preview semantics follow the PR 385 contract below; publication/version semantics follow PR 382.

Autosave is debounced by 900 ms and serial: a request uses its sent revision and identifiers, while typing in flight is
kept for the next request. A 409 stops saving without replacing local content; the author can explicitly reload or copy
their structured draft from a recovery dialog (manual selection also works without clipboard permission). Network errors
require an explicit retry, since the server may already have committed the request. Saved/changed/saving/error/conflict
states are announced; invalid chapter names/size prevent autosave. Unsaved edits are held in browser memory only; closing the tab or following a link
warns the author. Closing despite the warning discards unsaved edits. The editor does not write progress or publish lessons.

## Longread publishing and immutable versions (PR 382)

Every publish cuts a `LongreadRevision`: a never-updated copy of the settings, chapters (title, anchor, hidden) and blocks
(type, schemaVersion, content, optional title/hidden metadata) of the draft, with a number that only grows (`LongreadDocument.lastRevisionNumber` is
incremented under a row lock, so two publishes never share a number), the author and the time. Learners read only versions;
editing or restoring the draft never changes one. Everything is behind the `longreadEnabled` flag (404 when off).

| Call | Roles | Purpose |
|---|---|---|
| `GET /lessons/:id/longread/publish-check` | `lessonsCreate` | `{ ok, reasons, warnings }`; the same check publish runs. |
| `POST /lessons/:id/longread/publish` `{ revision }` | `lessonsCreate` | Publish or republish. `revision` is the draft revision the author saw: a different current one is `409 { currentRevision }`. Result `{ version, publishedAt, warnings }`. |
| `POST /lessons/:id/longread/unpublish` | `lessonsCreate` | New openings stop (404); versions, pinned versions and learners' progress stay. |
| `GET /lessons/:id/longread/versions` | `lessonsCreate` | `{ draftRevision, versions: [{ number, createdAt, author, published }] }`, newest first. |
| `POST /lessons/:id/longread/versions/:number/restore` `{ revision }` | `lessonsCreate` | Replaces the draft with a copy of that version (new block and chapter ids, same anchors, settings restored; `draftRevision + 1`, stale revision is 409). The version itself and all others are untouched. Returns the draft. |
| `GET /lessons/:id/longread/published` | `lessonsRead` (all roles) | The only longread read for learners, see below. |

**Refusal reasons.** Publish answers `422 { message, reasons: [{ code, message, chapter?, blockIndex? }] }` and creates nothing
when the draft has: no visible chapter with content (`empty_document`), a block type this server does not know
(`unknown_block`), a block that fails its schema (`invalid_block`), an internal `#anchor` link to a missing chapter
(`broken_link`), or more required chapters than visible ones (`required_chapters_exceed_visible`). Media and question blocks
(PR 386) add `file_unavailable`; audio/video and question types (PR 387-389) extend the same refusal list.

**Publish rules.** The first publish after changes creates the next number and makes it current, sets the lesson `published`;
publishing again after more changes is a republish (a new number). If the draft has not changed since the latest version,
publishing a published longread is `409` and publishing an unpublished one just switches that version on again (no duplicate).
Two concurrent publishes are serialised by the row lock: one wins, the other gets 409 (same draft revision) or the next number.
A longread lesson becomes `published` only through this action: `POST .../lessons` with `status: "published"` and
`PATCH /lessons/:id/status` to `published` before the first publish are `400`.

**Learner read and pinning.** `GET /lessons/:id/longread/published` returns `{ lessonId, version, publishedAt, schemaVersion,
settings, chapters: [{ title, anchor, blocks }], navigation, preview: false }` without hidden chapters or blocks (reader projection added in PR 385). The first open creates the learner's `Progress`
row (`in_progress`) with `longreadRevisionId` set to the current version; later opens return that pinned version even after
newer ones are published, while new learners get the latest. Answers are never carried over between versions. The draft is
never returned by this call; an unpublished or non-`published` lesson, a missing longread, another organization and the
flag being off are the same `404`.

**Audit.** `longread.published` (`version`, `republished`), `longread.unpublished`, `longread.version_restored`.

## Longread composite blocks (PR 384)

Four known block types join the registry; they are validated on every save (`PUT /lessons/:id/longread`) and again before publishing.

| Type | Content |
|---|---|
| `table` | `{ columns (1-12), widths? (one 1-100 weight per column), headerRow, rows: [{ cells: [{ runs, colSpan, rowSpan, covered }] }] }`, 1-50 rows. |
| `columns` | `{ count: 2 \| 3, columns: [{ id, blocks }] }`; `count` must equal the number of columns. |
| `tabs` / `accordion` | `{ items: [{ id, title (1-100), open?, blocks }] }`, 1-12 items. The two share one shape, so converting tabs to an accordion and back changes only the block `type`; order, titles, ids and nested blocks are kept (`open` exists only for the accordion). |

**Table merge rules.** Every row has exactly `columns` cells. A merged cell is its top-left origin cell with `colSpan`/`rowSpan`; every other cell it covers is `covered: true`, has no text and span 1. The server rejects a span outside the grid, overlapping merges, a covered cell with text (merging must not drop text; the editor moves the covered text into the origin cell) and a covered cell that no merge owns. Table cells hold text runs, edited as plain text in the current editor.

**Nesting.** Tab items, accordion items and columns hold nested blocks `{ id, type, schemaVersion, title?, hidden?, content }`. Nested types are the seven text types, `table`, and the containers themselves, up to 3 container levels (`400` beyond that), at most 50 blocks per slot and 200 per composite block. An unknown type cannot be nested (unlike at the top level, where it is kept as is).

**No cycles, no shared ids.** Every `id` in a composite block (nested blocks, tab/accordion items, columns) is unique, and a block whose own id appears inside its content is rejected (`a block cannot contain itself`). The whole draft is checked as one set: the same id in two blocks is `400 Duplicate block id`. Chapter and block copy (`duplicate`) give every nested id a new value consistently.

Deleting a tab, section or nested block leaves no dangling reference because composites reference nothing outside their own content; internal links still point only at chapter anchors.

## Longread as an entity: routes by longread id (PR 547)

A longread is an entity of its own (PR 546); PR 547 adds routes by its id. They need the longread feature flag
(otherwise `404`) and the `lessonsCreate` roles (administrator, instructor); learner reads need `lessonsRead`.
The lesson routes `/lessons/:id/longread…` stay as the transitional layer and reach the same document.

- `POST /longreads { title }` creates a longread without a course: one document, one empty chapter, `createdBy` the caller.
- `GET /longreads/:id` returns `{ id, title, createdBy, draftRevision, published, placements: [{ id, courseId, courseTitle, lessonId, order, required, status }], otherCourses }`:
  where the longread is used. An instructor sees only the courses they teach; the number of the others is `otherCourses`.
- `PATCH /longreads/:id { title }` renames it.
- `POST /longreads/:id/placements { courseId, required?, readAgain? }` uses the longread in a course by adding a lesson of type
  `longread` that shows the same document (`409` if it is already used there; the lesson is published when the longread is).
  `DELETE /longreads/:id/placements/:placementId` takes it out: the lesson and placement are soft-deleted, the longread, its
  other courses and every learner's progress and results stay.
- `GET|PUT /longreads/:id/draft`, `POST /longreads/:id/chapters/:chapterId/duplicate`, `GET /longreads/:id/publish-check`,
  `POST /longreads/:id/publish`, `POST /longreads/:id/unpublish`, `GET /longreads/:id/versions`,
  `POST /longreads/:id/versions/:number/restore`, `GET /longreads/:id/preview`, `POST /longreads/:id/embed/resolve` behave
  like the lesson routes with the same bodies and revision checks. The draft answers `{ lessonId, longreadId, … }`
  where `lessonId` is the first course lesson (files and exercises still hang on a lesson until PR 549) or `null`.
  Publishing and unpublishing set the status of every course lesson that shows the longread. Exercise blocks need a course:
  publishing a longread without one is refused as `question_unavailable`.
- `GET /longreads/:id/published?courseId=&chapter=`, `PUT /longreads/:id/position?courseId=` and
  `POST /longreads/:id/completion?courseId=` are the learner calls through the course the longread is used in
  (`404` if it is not used there); entitlement and progress are those of the course lesson. Since PR 548 `courseId` may be left out: see the next section.
- Who may edit: the organization administrator, the creator, and instructors of a course the longread is used in. Anyone else,
  and any other organization, gets `404`.
- Audit: `longread.created`, `longread.attached`, `longread.detached` (target type `longread`); draft, publish and restore
  calls by id are recorded with target type `longread`.

## Longread collaboration (PR 600)

The author routes below require `longread.edit` and access to the longread in the current organization.

| Method and path | Request and response |
| --- | --- |
| `POST /api/v1/longreads/{id}/editor-presence` | Send `{ sessionId, target }` with a tab UUID and a chapter or block target `{ kind, id }`. Use `target: null` to release the tab's lease. Returns the current draft revision and other authors' active leases with an expiry in Unix milliseconds. |
| `GET /api/v1/longreads/{id}/collaborators` | Optional `search` filters eligible invitation candidates by name. Returns `canInvite`, up to 30 candidates, and the 50 most recent recorded draft changes with author and time. |
| `POST /api/v1/longreads/{id}/collaborators` | The creator or an administrator submits `{ userId }` for an active employee with `longread.edit` in the same organization. Repeating an invitation leaves a single grant. |

A lease lasts two minutes, can be renewed by its tab, and applies to a chapter's fields and order or to the entire
targeted block. Draft saves keep the atomic revision check. A stale revision or a write affecting another author's
active lease returns HTTP 409. The editor polls every five seconds and merges independent block edits after reading
the latest draft.

## Longread progress by place (PR 548)

Progress is kept per place: a course (the course lesson's `progress` row, as before) or the longread read on its own
(`longread_readings`, one row per person and longread). Reading in one place never completes the other.

- `GET /longreads/:id/published`, `PUT /longreads/:id/position` and `POST /longreads/:id/completion` read the standalone place
  when `courseId` is left out. The answer has `lessonId: null`. Until assignments reach longreads (PR 552) a learner-only
  user gets `404` there (no way to be given the longread outside a course); administrators, managers and instructors can
  read it. An unpublished or deleted longread is `404`.
- What a person read on their own **before** the longread came into a course carries into that course the first time they
  open it there (position, finished chapters and the version they started on; the course counts it when it recomputes
  completion). Reading on one's own after the longread is in the course is not counted. `POST /longreads/:id/placements`
  accepts `readAgain: true` to switch the carry-over off for that course; `GET /longreads/:id` returns `readAgain` per place.
- `POST /longreads/:id/progress/reset { courseId?, userIds?, groupIds?, departmentIds?, includeDescendants? }` makes people
  read again in one place (`courseId` null or left out = standalone). Needs at least one target. Roles are those of
  `usersUpdate` (administrator, manager); a manager reaches only people of their own team, the others are counted as
  `skipped`. Answers `{ reset, skipped }`; `skipped` also counts people who have no progress in that place. For each person the
  replaced result (`status`, `score`, `completedAt`, `version`) is written to `longread_progress_resets`, the live row starts
  from the beginning on the latest published version, and a `longread_reset` notification is created (link to the lesson
  for a course place, none for standalone). Audit: `longread.progress_reset`.
- Exercises are counted by place too since PR 549: see the next section.

## Longread files and exercises without a course (PR 549)

Files, images, audio, video and exercises hang on the longread itself, not on a course lesson.

- `POST /longreads/:id/files`, `GET …/files/:fileId`, `PUT …/files/:fileId/content`, `POST …/files/:fileId/multipart/{initiate,complete,abort}`,
  `GET …/files/:fileId/{preview,download}?version&courseId` mirror `lessons/:id/longread/files…` (same author roles as the longread editor,
  same virus scan and cleanup). A file of a longread with no anchor lesson is stored with `courseId` and `lessonId` null.
- `GET|POST /longreads/:id/questions` (question bank of the draft), `POST /longreads/:id/exercises/:blockId/preview`,
  `GET /longreads/:id/exercises?version&courseId`, `POST /longreads/:id/exercises/:blockId/attempts?courseId` and
  `POST /longreads/:id/exercises/finish?courseId` mirror the lesson routes. `courseId` left out = the standalone place.
- Attempts are counted per place: the unique keys of `assessment_attempts` for exercises include `course_id` (a partial index covers
  the null course), so a person can answer the same block in the standalone longread and in each course without mixing results.
- `Assessment` and `AssessmentPlacement` carry `longreadId`; `POST /assessments/:id/placements` accepts `{ longreadId, blockId }` with no
  `courseId`/`lessonId`. The result of a longread exercise has `longread: { lessonId: string | null, longreadId, version }`.


## Longread list and folders (PR 550)

- `GET /longreads` lists longreads: `[{ id, title, folderId, createdBy, createdAt, updatedAt, published, courses: [{ id, title }] }]`
  sorted by title, at most 1000. The administrator sees every longread of the organization; an instructor sees the ones they
  created or that are used in a course they teach (same rule as the editor). Deleted longreads are not listed.
- Folders are the shared `/library-folders` tree with `scope: 'longread'`; `Longread.folderId` is optional (null = the root, so
  every existing longread stays in the root). Moving a longread is `POST /library-folders/bulk { scope: 'longread', kind: 'item', action: 'move', ids, parentId }`.
  Deleting a folder moves its longreads to the root; a longread is never deleted from the folder list. Only administrators
  manage the folders (403 otherwise); the list itself is open to everyone who may edit longreads.
## Longread list, creation outside a course (PR 551)

- `GET /longreads?search&status=published|draft&courseId|excludeCourseId&folderId|root&sort=title|updatedAt|createdAt&order&page&perPage`
  now answers `{ items, total, page, perPage, counts: { all, published, draft } }`; counts ignore the status filter.
  Visibility rules are unchanged (administrator: all; instructor: own and from taught courses).
- `POST /longreads { title, folderId? }` creates a standalone longread, optionally in a `longread` folder (404 for a foreign or
  wrong-scope folder). Instructors get 403; attaching to a course stays `POST /longreads/:id/placements`.

## Longread assignment, link and my materials (PR 552)

The standalone place (a longread read on its own, without a course) is no longer closed to learners. Same model as the
standalone test: `longread_assignments(longread_id, user_id, due_at, reminded_at)` and a link token on the longread.

- `GET /longreads/standalone/mine` (any reader): `[{ longreadId, title, dueAt, source, status: 'not_started'|'in_progress'|'completed' }]`
  for published longreads given to the person, nearest due date first.
- `GET /longreads/standalone/assignable` (administrator, manager): `[{ id, title }]`, the published longreads that can be given out.
- `POST /longreads/:id/assignments { target: 'user'|'group'|'department', targetId, dueAt }` → `{ assigned, changed }`. Allowed to the
  administrator, the author (or an instructor of a course that uses the longread) and a manager; a manager reaches only people of
  their own team (404 for anyone else). A longread that is not published is 404. Giving it again with the same due date changes
  nothing; a new due date resets the reminder. Each changed assignment creates a `longread_assigned` notification.
- `GET /longreads/:id/assignments` → `{ linkEnabled, items: [{ userId, name, dueAt, status }] }`, a manager sees only their team.
- `POST /longreads/:id/link` → `{ token }` creates or replaces the link, `DELETE /longreads/:id/link` → `{ token: null }` revokes it;
  administrator and author only (403 for a manager). Both delete the access of everyone who opened the previous link. Only the SHA-256 of
  the token is stored. The link is `/learn/longreads/:id?token=<token>`.
- `POST /longreads/:id/link/open { token }` → `{ allowed, title }`: a signed-in person opens the current link and may then read the
  longread; a wrong, renewed or revoked token and an unpublished longread are 404.
- `GET /longreads/:id/standalone/access` → `{ allowed, title }` or 404 for a learner without an assignment or an opened link.
- Reading a longread on its own (`GET /longreads/:id/published` and the position, completion, exercise and file calls without
  `courseId`) needs, for a learner, an assignment or an opened link; 404 otherwise. Staff roles read as before.
- A background job sends one `longread_due_soon` notification a day before the due date to people who have not finished.
  Resetting reading (PR 548) now links its notification to `/learn/longreads/:id` for the standalone place.

## Longread assignment rules and catalog (PR 595)

- `GET /longreads/:id/access-settings` returns rules, selectable departments and groups, and catalog settings for administrators.
- `POST /longreads/:id/assignment-rules` accepts `{ target, targetId, dueDays }` and returns `{ id }`. The target is a department
  or group UUID, or a built-in role. A deadline of 1–3650 days is calculated from the time the rule assigns the longread.
- `PATCH /longreads/:id/assignment-rules/:ruleId` accepts `{ enabled }`. The background worker checks current memberships for
  enabled rules every minute. It creates one assignment and one `longread_assigned` notification for each matching recipient
  without an assignment or completed standalone reading.
- `GET /longreads/:id/assignment-rules/:ruleId/history?page=1` returns `{ items: [{ userId, name, assignedAt }], hasNext }`.
  Pages contain up to 50 assignments created by the rule.
- `PUT /longreads/:id/catalog` accepts `{ catalogListed, catalogDescription, catalogCoverUrl, catalogDueDays }`. The description
  and HTTPS cover URL can be null. Showing a longread in the catalog requires a published revision.
- `GET /longreads/standalone/catalog` returns published, listed longreads available to the signed-in reader, with their description,
  cover and deadline in days. The list omits existing assignments. `POST /longreads/:id/catalog/enroll` rechecks folder access
  and returns `{ enrolled: true }` on success. Repeating enrollment leaves the existing assignment and its deadline intact.
- `GET /longreads/standalone/mine` reports the origin of each assignment in `source` with `manual`, `rule` or `catalog`.

## Longread analytics (PR 553)

- `GET /longreads/:id/analytics?place=all|standalone|<courseId>&page=1&perPage=25` (`private, no-store`; roles as for assignments:
  administrator, author or instructor of a course that uses the longread, manager for their own team). Answer:
  `{ longread, place, places[{ key, kind, title, readers, completed, inProgress, notStarted, completionPercent, averageProgress, medianSecondsToFinish }], summary, chapters[{ anchor, title, entered, completed, medianSeconds }], exercises[{ assessmentId, title, attempts, people, passed, averagePercent }], readers{ total, page, perPage, items[{ userId, name, department, place, status, percent, chapter, startedAt, updatedAt, completedAt }] } }`.
  `summary` of `all` is the sum of `places`; course and standalone numbers are never mixed. People assigned but not yet reading count as `not_started`.
  An unknown place or a longread the caller may not manage is 404. Reading time is the time from entering a chapter to finishing it.
- `GET /longreads/:id/analytics/export?place=…&locale=ru|en|kk|zh` → XLSX `longread-analytics.xlsx` (sheets: summary, chapters, exercises, readers; at most 5000 reader rows).

## Longread visual blocks and link preview (PR 556)

Six more known schema-version-1 block types, all strict data (no HTML, unknown keys rejected). They are top-level
blocks only; they cannot be nested in columns, tabs or an accordion. Rich-text fields are cleaned like image captions.

- `markedimage`: `{ fileId: uuid|null, alt, caption, markers: [{ id, x, y, label, text, color, icon }] }`; at most 30
  markers with unique ids; `x`/`y` are percentages 0–100 of the picture; `color` is `#RRGGBB`; `icon` is one of
  `info|warning|check|star|question`.
- `imagetext`: `{ fileId: uuid|null, alt, title, body, items: string[≤10], position: top|center|bottom, textColor:
  light|dark, shade: 0–80, height: small|medium|large }`.
- `timeline`: `{ orientation: vertical|horizontal, events: [{ id, label, title, text }] }`; 1–30 unique events.
- `flashcards`: `{ perRow: 1–5, cards: [{ id, front, back }] }`; 1–20 unique cards.
- `linkpreview`: `{ url: https-url|null, title, description, siteName, imageUrl: https-url|null }`. Addresses use the
  same rules as direct video URLs (HTTPS, no credentials or port, public-form host name). The reader only shows these
  stored values; it opens the page in a new tab (`rel="noopener noreferrer nofollow"`) and loads the picture with no referrer.
- `dialogue`: `{ stepByStep: boolean, characters: [{ id, name, color }] (1–6), lines: [{ id, characterId, text }] (1–60) }`;
  every line must belong to a character of the same dialogue.

## Longread showing blocks (PR 594)

Four more visual block types (top level only, schema version 1, strict, validated by `visualBlockSchemas` like the other visual blocks):

- `gallery`: `{ layout: grid|carousel, perRow: 2–4, items: [{ id, fileId: uuid|null, alt, decorative, caption ≤ 300 }] }`; 1–24 pictures with unique ids.
- `beforeafter`: `{ before: { fileId, alt, label ≤ 40 }, after: { … }, caption, start: 0–100 }`.
- `counters`: `{ items: [{ id, kind: number|ring, value, max > 0, decimals: 0–2, prefix ≤ 10, suffix ≤ 10, label 1–100 }] }`; 1–8 unique items; the value of a ring lies between 0 and `max`; numbers are finite and within ±1 000 000 000.
- `stepsimage`: `{ side: start|end, steps: [{ id, title 1–150, text (rich, ≤ 1000), fileId|null, alt, decorative }] }`; 1–12 unique steps; a step without a picture keeps the picture of the step before it.

Every picture of these blocks is a file of the same longread and a picture type (`file_unavailable` / 400 for a wrong reference). A null file of a gallery or
of «before and after» is a draft placeholder and blocks publication, a step without a picture does not. A picture without `alt` (and without `decorative`, which
«before and after» does not have) gives `missing_image_description` at publication, once per block. In a knowledge-base article the blocks are `described`
(pictures with captions, the numbers as a list, the steps as headings with text and pictures); in the package they are `script` (`ARTICLE_RULES`, `PACKAGE_BLOCK_SUPPORT`).
The reader draws them from this data only: nothing is HTML, and with «reduce motion», saved data or paused animations the counters show the final values at once.

## Longread animation block (PR 590)

A seventh visual block type, `animation` (top level only, schema version 1, strict):
`{ kind: image|lottie|video, fileId: uuid|null, alt, decorative: boolean, caption, width: 10–100, align: start|center|end, loop: once|loop }`.
`image` references a picture file (GIF, animated WebP, APNG as `.png`, or SVG), `lottie` a Lottie JSON file, `video` an MP4/WebM file
that the reader plays muted. The file group follows `kind` (picture / Lottie / video), so a file of the wrong type is refused like any
other wrong reference; a null file is a draft placeholder and blocks publication (`file_unavailable`). A picture or animation without
`alt` and without `decorative` gives the `missing_image_description` warning at publication, like `image`. In a knowledge-base article
and in the package the block is `described` / `script` (`ARTICLE_RULES`, `PACKAGE_BLOCK_SUPPORT`).

Uploads (see `STORAGE_UPLOAD_STATUS.md`): `image/svg+xml` (`.svg`, up to 1 MiB) is **refused** when it contains a DOCTYPE or entity, a
processing instruction, `script`, `foreignObject`, embedded documents, event handlers, or any `href`/`src`/CSS `url()` that does not
point inside the file (`#id`) or carry an embedded PNG/JPEG/GIF/WebP; `application/json` (`.json`, up to 1 MiB) must be a Lottie
animation with at most 300 layers (including precompositions), at most 4096×4096 and 120 frames per second, without expressions (a string under
`x`), without outside picture files or fonts, and not nested deeper than 64 levels. Both checks run on the buffered and the multipart
path after the scan.

### Picture movement (PR 591)

The `image` block (and a document or chapter cover) accepts an optional strict `motion` object written by the «Animate» window; it is data
only (no code, no HTML, no file): `{ mode: preset|parts|steps, preset: zoom|panRight|panLeft|kenBurns|sway|pulse|revealLeft|revealBottom|revealCircle|shimmer,
speed: slow|normal|fast, repeat: once|loop, printFrame: start|end, parts: [{ id, shape: rect|ellipse|free, points (percent of the picture; two corners for a rectangle or
oval, 3–24 points for a contour), motion: sway|pulse|rotate|appear|float|glow, delay 0–10 s }] (at most 8), steps: [{ scale 50–300, x/y −50…50, rotate −45…45,
opacity 10–100 }] (at most 5), callouts: [{ id, kind: arrow|frame|highlight|marker|label, x, y, w, h, text ≤100 plain characters, step 1…steps }] (at most 10) }`.
A `parts` movement needs at least one area and a `steps` movement at least one step; ids are unique; a callout names an existing step. The file reference and
all publication checks of the picture are unchanged, and the picture file itself is never modified. In an article and in the package the block stays `image`
(the movement is dropped there). The reader computes the movement on the device.

`markedimage` and `imagetext` pictures are owned image references like `image` (same publication checks, snapshots,
restore and cleanup). A null picture or a `linkpreview` without an address is a draft placeholder and blocks publication
(`file_unavailable`).

`POST /lessons/:id/longread/link-preview` and `POST /longreads/:id/link-preview` accept strict `{ url: string }`
(1–2048 characters) with `lessonsCreate`, lesson course scope or longread authorship, and answer
`{ url, title, description, siteName, imageUrl }` read by the **server**. This is the only place where the server
fetches an author-supplied address, so it is guarded against reaching internal addresses (SSRF): HTTPS only, no
credentials or custom port, the host is resolved by the server and every resolved address must be public (loopback,
private, link-local, shared CGNAT, multicast, reserved and documentation ranges, IPv4-mapped IPv6 included, are refused
— one non-public answer refuses the whole request), the connection is pinned to the checked address (no second DNS
lookup), redirects are followed by hand at most 3 times and each target is checked again, the wait is 5 seconds, only
`text/html` answers are read and at most 512 KiB of them. Only plain text (tags and entities removed, length-limited) and
one HTTPS picture address are returned; no HTML is stored. A refused address answers 400, an unreachable or unreadable
page 502.

## AI layer (PR 560, PR 599)

AI requests use the organization's consent, limits and journal. The server invokes the configured provider. Request schemas live in `@lms/shared/ai`.

- Provider is chosen by the environment variable `AI_PROVIDER`: `off` (default for text)
  or `test` (a predictable answer without a network; refused when `NODE_ENV=production`). Any other value stops the API at start.
  With `AI_PROVIDER=off`, an optional HTTPS adapter configured by `AI_ANIMATION_ENDPOINT` handles image animation.
  `AI_ANIMATION_API_KEY` is an optional Bearer token used only on the server.
- `GET /ai/status` (`lessonsCreate`) answers `{ available, features[] }`. It is `available: false` unless a provider exists, the
  organization switched AI on, agreed to the **current** consent text and allowed at least one function. Editors show an AI
  button only when their function is listed; any error means "show nothing".
- `GET /ai/settings` and `PUT /ai/settings` (administrator only). Body: `{ enabled, features[] (translate, exercise, image,
  image_description, image_animation), monthlyLimit (0–100000), dailyUserLimit (0–1000), consent }` (strict). `enabled` without
  `consent` is 403; `consent: true` records the date, the administrator and the consent text version once per version; `consent: false`
  withdraws it. Defaults: off, no functions, 200 per month, 20 per day per person. Audited as `ai.settings_changed`
  (target `organization`, metadata holds the choices, never text).
- `GET /ai/usage` (administrator only): this month's used count, limit and count per function, and the last 20 journal rows.
- `POST /ai/draft` (`lessonsCreate`) supports text and image animation. A text body `{ feature, text (1–20000), language? (ru|en|kk|zh) }` returns `{ draft: true, text }`.
  For `feature: "image_animation"`, send `{ feature, action, image }` with a supported action and a Base64 JPEG (up to 96,000 characters).
  The image request requires consent version 2. It returns `{ draft: true, webp }` with an animated WebP in Base64 and a duration of at most five seconds.
  Order: no provider 503; AI off, no valid consent or function not allowed 403 (journal row `refused`); monthly (organization) or
  daily (person) limit used up 429 (`refused`, not counted); otherwise the request is counted under a per-organization lock (so
  parallel requests cannot overspend), the provider is called (30 s for text, 60 s for animation), the row becomes `ok`. A provider failure answers 502
  `The AI service did not answer` and stays counted as spent (`error`). Limits use UTC month and day.
- The journal `ai_request_logs` holds feature, provider name, outcome, input and output sizes in characters, duration, user and time;
  never the text, the answer, a picture or a key. The text is not stored anywhere, and a provider failure is logged as its kind only.
- The author reviews the image animation draft before accepting it. Acceptance uploads the WebP through the longread file API. The original block changes after that file passes scanning.

## Look of a longread (PR 557)

Everything is data (a colour, a preset name, a file id); the reader turns it into CSS variables by allowlist. No CSS or HTML is stored.

- The longread settings may carry `theme: { accent: '#RRGGBB' | null, headingFont, bodyFont }` (strict). A font is
  `{ kind: 'preset', preset: 'system' | 'serif' | 'rounded' | 'mono' }` or
  `{ kind: 'custom', fileId, name (1–80), rightsConfirmed: true }`: the author confirms the right to use the font, and a custom font
  cannot be saved without it. The accent must read on white (WCAG AA, contrast at least 4.5), otherwise 400. On the dark page the
  reader lightens the accent until it reads there too; in the high-contrast mode the mode's own colours win.
- PR 588: the theme may also carry a strict `motion: { enabled, effect, speed, parallax, progressBar, stickyTitle }` (all optional with
  defaults `false`, `fade`, `normal`, `false`, `false`, `false`; `effect` and `speed` as for a block). A longread without `motion` has no
  animations; a block's own `effect` wins over the longread default. The API only stores and returns it; the reader applies it.
- A chapter may carry `background: '#RRGGBB' | null` (column `longread_chapters.background`, a DB check allows only that form).
  It must keep the dark page text readable (contrast at least 4.5), otherwise 400; on the dark page it is only a faint tint.
  Save leaves an omitted `background` unchanged and clears it with `null`; duplicate, publish (snapshot), restore and the learner
  read carry it.
- Custom font files are owned files of the longread like pictures: `font/woff2` (`.woff2`) and `font/woff` (`.woff`), the file
  header (`wOF2`/`wOFF`) and the declared length are checked after the upload, at most **2 MiB**; the same upload, scan and
  immutability rules apply. Fonts are accepted only by the longread file routes (every other upload path still refuses them) and are
  never attachments. A reference to a file that is not a font, or is not in this longread, answers 400; publishing needs the font
  scanned. The reader loads the font through the same short-lived file address as a picture (`font-src` allows `https:`), and the
  text stays in the system font until it arrives or if it cannot be loaded.
- `GET /longreads/default-theme` (`lessonsCreate`) answers `{ theme: LongreadTheme | null }`: the look new standalone longreads
  start with (an invalid stored value is ignored). `PUT /longreads/default-theme` (administrator only) takes a theme, refuses a
  custom font (a font belongs to one longread's files) and a pale accent, and is audited as `longread.default_theme_changed`
  (target `organization`). The value lives in `organizations.longread_default_theme`.
- Block templates (15 ready sets built from ordinary blocks) are created in the editor and need no API.

## Continue button look and grading by a test (PR 555)

- The `continue` block content may carry `label` (text, at most 60 characters, trimmed; empty means the default word) and `color`
  (`primary` default, `secondary`, `danger`; the three button looks of the design system, never a free colour). Both are optional and a
  block without them parses and gates exactly as before; the server still decides what is open (`mode`, `minViewSeconds`), and the part
  after a closed button is not sent and `complete` for it answers 422.
- The longread settings may carry `grading: { mode: 'none' | 'test', assessmentId }`. With `mode: 'test'`, publishing needs that test in a
  visible exercise block, otherwise 422 with reason `grading_test_missing`. Without `grading` (or `none`) nothing changes.
- `GET /longreads/:id/analytics` adds `grading: { assessmentId, title, graded, passed, averagePercent } | null` (of the published
  version, for the chosen place) and `grade: { percent, passed } | null` on each reader: the last final result of that test in the
  place the person reads in. The XLSX gets a grade column for the readers sheet when the longread is graded.

## Package settings of a longread (PR 561)

The longread settings (`PUT .../draft`, `GET .../draft`, the published snapshot, duplicate, restore and the exchange file) may carry
`package: { viewDays: 1–3650 | null (default null), blockPrint: boolean (default false) }` (strict; any other field is 400).
They are the settings a later SCORM/xAPI package will use. Nothing applies them yet: reading, printing and files ignore them, and
there is no export route. A save that omits `package` leaves the stored value unchanged only because the editor sends the settings
whole; the server stores exactly what it receives. The model of the future package is described in
`docs/contracts/LONGREAD_PACKAGE_MODEL.md` and `@lms/shared/longread-package`.

## Longread exchange between organizations (PR 559)

Exchange routes require `lessonsCreate` or the equivalent `longread.edit` permission. Longreads must be enabled for the
organizations involved. Export and code issuance additionally require ownership of an active longread in the caller's organization.

- `GET /longreads/:id/exchange/export` downloads the saved draft as a signed `.longread` file, up to 256 MiB.
- `POST /longreads/:id/exchange/code` returns `{ code, expiresAt }`. The new code replaces the previous code and lasts 24 hours.
- `POST /longreads/exchange/import` accepts a multipart `file` from the same installation.
- `POST /longreads/exchange/redeem` accepts `{ code }` and consumes it in the transaction that saves the copy.

Both import routes return `{ id, title }` for a standalone draft owned by the caller. The draft has its own chapters, blocks,
questions, and stored files. Chapter anchors, settings, theme and localized content are preserved. On author draft routes,
`settings.languageVersions` accepts optional `ru`, `en`, `kk`, and `zh` entries with a `title` and ordered `chapters` with
anchors. Exchange failures provide a reason in `error.details[].code`. The file signature, contents and types are validated on
import. File limits and storage behavior are documented in [STORAGE_UPLOAD_STATUS.md](STORAGE_UPLOAD_STATUS.md).

## Longread reader marks and deleting a longread (PR 593)

A reader keeps their own bookmarks, colour highlights and notes per place: a course lesson (`/lessons/:id/longread/marks…`) or a
longread read on its own (`/longreads/:id/marks…`). Both pairs of routes need `longread.read` and the same access check as reading.

- `GET …/marks` answers `LongreadMark[]` (`{ blockId, bookmarked, color, note, updatedAt }`) of the signed-in user only (`private, no-store`).
  Nobody else reads them, including a manager or an administrator: every query is scoped by the session user.
- `PUT …/marks/:blockId` takes a strict body with at least one of `bookmarked` (boolean), `color` (`yellow|green|blue|pink|null`) and
  `note` (text up to 1000 characters or `null`; trimmed). It answers `{ mark }`; `mark` is `null` when nothing is left and the row was removed.
  The block id must be a UUID; more than 300 marks in a place is 409. Two quick taps on one block do not make two rows.
- `DELETE …/marks/:blockId` removes the row (repeating it changes nothing).
- Marks are stored in `longread_reader_marks`, apart from the reading progress, so resetting progress (PR 548) does not touch them.
  Search over the text is done in the browser over the chapters the server already sent: text of a closed chapter or behind a closed
  «Continue» is never sent, so it cannot be found.
- `DELETE /longreads/:id` (`longread.edit`, only the administrator or the creator) marks the longread deleted, closes its standalone link and writes the
  audit action `longread.deleted`. A longread that is still in a course answers 409 with code `longread_in_use`: detach it from the courses first.
  Results already collected stay in the database.

## Longread learner reader and author preview (PR 385)

`LearnerLessonDetailPage` opens the published reader for a longread. Before pinning or returning content, the API
checks the organization flag, non-deleted lesson/course and, for learner-only users, a published course and fresh
entitlement through the existing learning-target resolver (direct/group/department/position assignments or enabled
self-enrollment). Revoking access therefore also blocks a previously pinned reader with 404. Existing instructor
course scope and role policies still apply. No new roles or navigation entries are introduced.

- `GET /lessons/:id/longread/published?chapter=<anchor>` restores the saved cursor, or opens a visible, already
  accessible chapter. `navigation` contains `chapter`, nullable `headingIndex`, `allowedAnchors`, `previousAnchor`,
  `nextAnchor`. Chapter anchors survive renaming. Hidden/foreign/unknown chapters answer 404. Sequential mode
  omits the bodies of unvisited chapters; direct GET of an unvisited chapter is 404.
- `PUT /lessons/:id/longread/position` accepts only `{ version, chapter, headingIndex?, mode? }`; mode is `navigate`
  (default) or `bookmark`. The user/organization come from the session. A row lock serializes position updates and
  keeps the visited frontier monotonic. Sequential navigation allows at most the next chapter; the client cannot
  submit its own frontier. A heading index addresses a visible heading in that pinned chapter. A stale version or
  bookmark arriving for a previous chapter is 409; an invalid heading is 400. The response is the same reader view.
- `GET /lessons/:id/longread/preview?chapterId=<uuid>` is author-only (`lessonsCreate` + existing course scope).
  It reads the saved draft, filters hidden chapters/blocks and returns `preview: true`, `version: null`,
  `draftRevision` and navigation through all visible draft chapters. Unknown/hidden/foreign chapter IDs are 404.
  It never calls the published-reader pinning path and creates no progress, attempts or certificates. The editor
  enables preview after saving a visible chapter; width presets are desktop, tablet (768 px) and phone (375 px).

Reader preferences use the existing draft `settings`: `readingOrder` free/sequential, `requiredChapters` (0–200,
validated against visible chapters on publish), `tableOfContents` expanded/collapsed/off, `direction` ltr/rtl,
`allowCopy`. Heading content additionally accepts optional boolean `excludeFromToc`: the heading stays in the text.
H2/H3 form nested contents; collapsed/off contents leave no reserved column. Rendering is read-only React text and
an allowlist of typed blocks/links, never HTML. Unknown/future blocks show a safe placeholder. The reader is lazy
loaded without TipTap. URLs and chapter counts use bidi isolation; code remains LTR. With `allowCopy: false`, copy
buttons are omitted, while text selection, keyboard copying and assistive technology remain available. This is a
UI preference, not content protection.

The existing `Progress` stores `longreadReadingState` (pinned version, chapter anchor, heading index and greatest
visited chapter index). Chapter/heading links and browser history restore reading position. Navigation is **not**
chapter completion: neither status, score nor completion time is changed by position writes, and the reader offers
no generic complete-lesson action. Required chapters are configured/displayed here; assessment/time conditions and
server chapter-completion rules belong to PR 390. Preview uses local navigation and never calls the position API.


## Longread language versions (PR 596)

Draft settings accept optional `translations: { primary, versions }`. The primary language and
the keys of `versions` use `ru`, `en`, `kk` or `zh`. Each additional language maps field
keys to `{ source, text }`. An empty map adds a language with the same structure and no
translated fields. An entry applies only while its source text matches the field. Draft saves
use the existing revision check. Publish and publish-check responses include
`incompleteLanguages: [{ language, missing }]` when translation settings are present.

Both longread reader routes accept an optional `language` query parameter on `GET .../published`
and an optional `language` field in the JSON bodies for `PUT .../position` and
`POST .../completion`. With no explicit selection, the reader uses the profile language.
Missing fields display the primary text. The reader response for a configured document
includes `language: { primary, requested, available, fallbackChapters, fallbackCover }`.
Its publication revision, chapter anchors, block IDs used for completion, progress and
grades are shared across the language versions.

`GET /longreads/:id/analytics` and `GET /longreads/:id/analytics/export` accept an optional
`language` filter for the most recent reading language in each place. If the requested
version is unavailable, reading is counted under the primary language. Omitting the filter
includes existing records without a recorded reading language. The export's `locale`
parameter controls the workbook labels.

## Longread images, covers and attachments (PR 386)

Files reuse `CourseMaterial`, the existing quarantine/scanner and `MaterialMultipartUploadService`. A nullable
`longreadDocumentId` marks version-owned files; ordinary material lists omit them and every generic material ID
route rejects them (404), including download, replacement and deletion. New file APIs use the lesson's editing
scope (`lessonsCreate`, admin/assigned instructor) and the organization flag.

- `POST /lessons/:id/longread/files` accepts strict `{ files: [{ fileName, mimeType, sizeBytes }] }`, 1–20 files,
  atomically creates metadata and returns descriptors (`id`, name/type/size, scan status/reason). There is no file
  count limit across the document; existing structured-document size limits still apply. Each file is at most
  50 MiB. Images: JPEG/PNG/GIF/WebP; attachments: PDF/DOC/DOCX/PPT/PPTX/XLS/XLSX. Extension and MIME must agree.
- `GET .../files/:fileId` returns author-visible metadata/scan status, never storage keys or a quarantine URL.
- `POST .../files/:fileId/content` uploads multipart field `file` through the existing 8 MiB buffered path.
  `POST .../files/:fileId/multipart` starts the existing 8 MiB-part direct upload from registered metadata;
  `POST .../multipart/:uploadId/complete` accepts ordered `{ parts: [{ partNumber, etag }] }` (at most seven),
  and `DELETE .../multipart/:uploadId` aborts and marks an unattached reservation rejected. The existing size verification and expired-upload cleanup apply.
  A file ID can be uploaded once: a reservation prevents concurrent sessions/replacement. Replacing an image or
  attachment creates a new ID, preserving published bytes. Failed uploads can be removed/replaced in the editor.
- `GET .../files/:fileId/preview` is author-only and requires an available, scanned file of this document.
  `GET .../files/:fileId/download?version=N` uses `lessonsRead` plus existing course scope and the learner reader's
  fresh entitlement check. The requested version must match the learner's pinned version; the file must occur in
  its accessible projection (including covers). Hidden/locked chapter bodies/covers confer no download access.
  Deleted parents, another organization/document, revoked access, unpublished lessons, unavailable scans or the
  disabled flag are 404. Author file preview never pins a version or creates progress/attempts/certificates.

Both URL endpoints return `{ url, expiresIn, fileName, mimeType, sizeBytes }` (existing `S3_PRESIGNED_TTL_SECONDS`, default/max 300 seconds). Images receive inline signed GETs;
attachments force attachment disposition/octet-stream. The browser obtains a fresh URL for each download and
refreshes image URLs before expiry. Signed links remain bearer links until their maximum five-minute expiry.
They are not stored in document JSON or snapshots.

Content is verified before a clean scan verdict can promote a longread file: magic bytes, OOXML central-directory
members and archive safety limits, or the expected OLE document stream for legacy Office. Inspection uses bounded
S3 ranges (at most 1 MiB each), including for multipart files; invalid content is rejected and quarantine removed.
Scanner errors, timeout, infection and missing configuration remain fail-closed. The shared upload registry now
also recognizes legacy Office and PPTX; longread policy additionally checks the filename extension.

`image` content is `{ fileId: uuid|null, alt, caption, width: 10..100, align: start|center|end }`; null is a draft
placeholder. `attachments` contains `files: [{ fileId, label? }]`. Document cover is optional nullable `settings.cover`
with the image shape; chapter cover is optional nullable `cover`. Omission preserves an existing chapter cover;
explicit null removes it. Save validates owned file references and touches their retention timestamp under the draft
transaction. Publish-check/publish refuse missing, wrong-type, pending or rejected files with `file_unavailable`.
Copies remap block identifiers while retaining file IDs. Publication and restore retain cover/file references in
immutable settings/chapter snapshots, so removing/replacing a draft file does not affect a published/pinned version.
The existing editor supplies alt/caption/size/alignment, covers and batches of attachments; text is safely rendered
and decorative images may use empty alt text. RU/EN/KK/ZH and existing role shells are retained.

## Assessment placements (PR 522)

`POST /assessments` accepts an omitted `courseId` for an organization administrator.
`lessonId` requires a course. Existing course-bound clients can continue to create and attempt
assessments using their original course and lesson. The assessment response keeps the original
`courseId`, which is nullable. Edit questions and settings through the existing assessment endpoints.

Organization administrators use `GET /assessments/:id/placements` to list active placements,
`POST /assessments/:id/placements` with `{ courseId, lessonId?, longreadBlockId?, questionId? }`
to attach an existing assessment, and `DELETE /assessments/:id/placements/:placementId` to detach it.
A longread placement requires the target lesson, exercise block and a question from that assessment.
The block is updated in the draft and takes effect when published. Published longread versions keep
their frozen questions and results. Detaching preserves stored attempts and their placement IDs.

`POST /assessments/:id/attempts` takes optional `placementId` in the body.
The timed start endpoint takes it in the query string. Omission selects the original placement
for older assessments or standalone mode for assessments created without a course.
Explicit standalone submission uses JSON `null`, and timed start uses `?placementId=standalone`.
An explicit course or lesson placement uses its UUID. Exercise blocks use the longread endpoints.
Attempts and results can be filtered by `?placementId=<uuid>` or `?placementId=standalone`.
Omitting the filter returns results across places. Course analytics uses attempts recorded
against the course and excludes attempts tied to a longread revision. Course progress and
certificate issuance use the recorded course. Standalone attempts have no course and do
not issue course certificates.

## Assessment analytics (PR 533)

`GET /assessments/:assessmentId/analytics` uses the assessment-attempt read policy and
the existing course and manager team scopes. Only completed attempts counted toward
results are included. Query filters are `place` (`all`, `standalone`, `course`, `longread`),
`from` and `to` (inclusive UTC dates), `departmentId`, `groupId`, `userId`, and `attemptId`.
`page` selects a 25-row page of attempt details. Card totals cover all matching attempts.
The place counters apply the other filters before the place selection, so the combined
counter is the sum of the three places. An attempt tied to a longread revision is
counted under longread even when the revision belongs to a course.

`GET /assessment-analytics/layout` returns `{ cards }` for the caller.
`PUT /assessment-analytics/layout` replaces it with the submitted ordered array of
unique `{ id, enabled }` entries and returns `{ cards }`. Both routes use the same
assessment-attempt read policy. The layout is scoped by user and organization.

## Survey mode of a test (PR 540)

An assessment has `mode`: `graded` (default) or `survey`; `POST /assessments` and `PATCH /assessments/:id` accept it, the editor
`settings.mode` is optional (a draft without it keeps the current mode), and `GET /assessments/*`, the library and
`GET /assessments/standalone/mine` return it. A survey must be standalone: setting `survey` on an assessment that has a course, a
lesson or a placement, or placing a survey in a course, answers 400; changing the mode after any attempt answers 409. A survey offers
`single_choice`, `multiple_choice` and `short_answer` questions only (400 otherwise) and is published without correct options.

Attempts of a survey (`POST /assessments/:assessmentId/attempts`) store the answers as given: `score`, `maxScore` and `percentage` are
0, `passed` is `false`, no answer is `isCorrect` or `reviewPending`, no certificate and no result notification are created, and
`POST /assessments/:assessmentId/attempts/answer` returns no correctness. The attempt result carries `assessment.mode`.
The library `passRate` of a survey is `null`; surveys are left out of the learner and team averages and of the folder summary export.

`GET /assessments/:assessmentId/survey-report` (assessment-attempt read policy, team scope for managers) answers
`{ assessment: { id, title }, respondents, questions: [{ id, type, title, answered, options: [{ id, text, count, percent }],
texts: [{ attemptId, name, text }] }], rows }`; answers are tied to the employee (a survey is not anonymous). 404 for a test that is
not a survey. `GET /assessments/:assessmentId/survey-report/export?format=xlsx|pdf&locale=en|ru|kk|zh` returns the same data as a file,
one row per respondent and one column per question.

## Assessment analytics exports (PR 534)

`POST /assessments/:assessmentId/analytics/exports` accepts `{ format, view, locale, filters }`.
Formats are `xlsx` and `pdf`. Views are `results`, `questions`, and `folder`.
Locales are `en`, `ru`, `kk`, and `zh`. Use the analytics filters above in the
`filters` object. The export includes every matching row regardless of `page`.
The folder view covers assessments directly in the selected assessment's folder and
returns 404 if the assessment has no active folder.

A synchronous response is a `200` attachment with the requested file's media type.
A queued response is `202` with `{ statusUrl }`. Poll that URL with `GET` to
receive `{ state }`, where state is `pending`, `failed`, or `completed`. A completed
response includes `downloadUrl`. An authenticated `GET` to that URL returns the
attachment. Job URLs are relative to the API base and are available for up to 24 hours.

All three routes use the assessment-attempt read policy and the analytics course and
team scopes. Only the requesting user can read the job in its organization. The file
route rechecks access to the exported assessments and attempts and returns 404 if the
file is unavailable or the caller can no longer read its contents.

## Standalone assessment assignments (PR 523)

Who may assign a test (PR 584): the administrator, the test's author, a manager (only to their own
team: recipients outside it are skipped, and a user target outside it answers 404) and the roles
(`instructor`, `manager`) and named staff the author chose with `PUT /assessments/:id/standalone/grants`
body `{ roles, userIds }` (`GET` reads them; only the administrator and the author may call either;
others get 403). A manager who is neither author nor named may assign but not create a link.

`POST /assessments/:id/standalone/assignments` works for a published assessment
created without a course. The body is `{ target: "user" | "group" | "department", targetId, dueAt }`.
Group membership and primary department membership, including descendants, are expanded at
assignment time. Repeating a request with the same deadline leaves each employee's assignment
and notifications unchanged. Changing the deadline updates the existing assignment.

`GET /assessments/standalone/mine` lists the caller's standalone assignments and published
course tests, with the nearest deadlines first and only the caller's attempts. The in-app
reminder runs through the background worker in the 24 hours before the deadline for employees
without a passing attempt. A deadline is advisory.

Whoever may assign with a link right (see above) creates or rotates a link with `POST /assessments/:id/standalone/link` and revoke
it with `DELETE` on the same path. Only the digest is stored. A signed-in employee from the
same organization may supply the token as `?token=` on quiz, timed start and submission
requests. Rotation and revocation invalidate the old token. An employee with a direct
assignment can still open the test from their list. Results use the existing standalone
filter and team scope for managers.

## Assessment question types and server grading (PR 388)

The existing `Assessment` question, quiz, preview, attempt, result, report and certificate endpoints
remain the only assessment system. No new route or role is introduced. Author access still uses
the existing organization/assigned-course guards; learners cannot read author question/option endpoints.

`single_choice`, `multiple_choice` and legacy `true_false` retain their existing option UUID protocol:
`{questionId, selectedOptionId}` or `{questionId, selectedOptionIds}`. An option ID identifies the
choice independently of randomized display order, rather than indexing into an answer key.
Multiple-choice IDs must be a nonempty duplicate-free set belonging to that question. `isCorrect`
means exact set equality in every scoring mode; legacy integer scores and rounding remain unchanged.

New definitions are stored in nullable `AssessmentQuestion.definition`. Author create/PATCH accepts
the following strict JSON shapes; the nested `type` must match the question's outer `type`.
PATCH validates the resulting type/definition together and writes both atomically. Switching from
a defined type to a legacy option type requires explicitly clearing `definition: null`.

| Type | Author-only `definition` | Submitted `response` (alongside `questionId`) |
| --- | --- | --- |
| `true_false` (typed form) | `{type:"true_false",correctAnswer:false}` | `{type:"true_false",value:false}` |
| `matching` | `{type:"matching",left:[{id,text}],right:[{id,text}],correctPairs:[{leftId,rightId}]}` | `{type:"matching",pairs:[{leftId,rightId}]}` |
| `ordering` | `{type:"ordering",items:[{id,text}],correctOrder:[id]}` | `{type:"ordering",itemIds:[id]}` |
| `fill_blank` | `{type:"fill_blank",blanks:[{id,acceptedAnswers:[string]}],caseSensitive,whitespace}` | `{type:"fill_blank",blanks:[{blankId,value}]}` |
| `short_answer` | `{type:"short_answer",acceptedAnswers:[string],caseSensitive,whitespace}` | `{type:"short_answer",text:string}` |
| `image_drop` (PR 539) | `{type:"image_drop",background:material,objects:[{id,text}],zones:[{id,shape:"rect"\|"ellipse",x,y,width,height}],correctPairs:[{zoneId,objectId}]}` | `{type:"image_drop",placements:[{zoneId,objectId}]}` |
| `card_sort` (PR 539) | `{type:"card_sort",categories:[{id,text}],cards:[{id,text,image?}],correctPlacements:[{cardId,categoryId}]}` | `{type:"card_sort",placements:[{cardId,categoryId}]}` |

PR 539: `image_drop` and `card_sort` are two more defined types (migration `20261128140000_assessment_image_drop_card_sort`
adds the enum values and extends the typed-response check). `background` and a card `image` are the stored string of an
uploaded assessment image (the same format as a question material; links are refused). Zone `x`, `y`, `width`, `height` are
percentages of the picture (0–100, at least 2 wide/high, inside the picture); there are 1–30 zones and 1–30 objects, every zone
has exactly one correct object, one object may be correct for several zones, and an object may be correct for none (a
distractor). `card_sort` has 2–4 categories and 2–50 cards, a card has text, an image or both, and each card has exactly one
correct category. A learner's answer must place every zone/card exactly once; the score is the share of correct zones/cards in
the proportional modes and all-or-nothing otherwise. Drafts may be incomplete. The learner projection carries the background,
objects (shuffled), zones, categories and cards (shuffled), never `correctPairs` or `correctPlacements`. Matching accepts extra
right-hand answers that belong to no pair: every left item has its own answer, an answer is used at most once, and the right
list may be longer than the left list.

Matching and ordering require 2–50 items, unique IDs (1–64 ASCII letters, digits, `_`, `-`),
and a full bijection/permutation using only the definition's IDs. Matching has one correct right item per left item
(extra right items are allowed since PR 539). Fill-blank requires 1–50 unique blank IDs and an entry for every blank; empty submitted text
is a valid wrong answer. Short answer and each blank allow 1–50 distinct, nonempty normalized answer
variants; each variant/submitted text has at most 4000 UTF-16 code units. Display item text is at most
2000 characters. Text must be well-formed Unicode without NUL (the PostgreSQL JSONB constraint).
Type/ID substitution, duplicate items, missing/foreign items, unknown fields and
multiple answer formats are rejected before any attempt/result/certificate is written. The client
cannot submit `score`, `isCorrect` or an answer key. Defined questions do not use option CRUD.

Boolean values are actual JSON booleans (including `false`), never strings or numeric coercions.
Legacy true/false questions without a definition still require their existing selected-option UUID;
the API does not guess boolean meaning from localized option text or position.

Text comparison always normalizes Unicode to NFC. `caseSensitive:false` then uses locale-independent
Unicode lowercase; punctuation/diacritics are preserved, with no fuzzy matching. `whitespace` is
required and is one of `exact` (preserve spaces), `trim` (trim ends only), `collapse` (trim ends and
replace runs of JavaScript Unicode whitespace with one ASCII space). An author must choose both
policies explicitly. Variants which become identical or empty under that policy are rejected.

For a defined composite question let `N` be the number of pairs/positions/blanks and `C` the number
correct. Every response must still be structurally complete; partial credit never legitimizes a
malformed response. Ordering compares the item at each position, not edit distance or adjacent pairs.

| Scoring mode | Defined matching/ordering/fill-blank score for `P` points |
| --- | --- |
| `all_or_nothing` | `P` if `C=N`, otherwise `0` |
| `proportional` | `round(P*C/N)` |
| `proportional_with_penalty` | `round(P*max(0,C-(N-C))/N)` |
| `per_option` | `round(P*C/N)` — each complete pair/position/blank is one judgment |

Atomic boolean and short-answer questions use all-or-nothing in all four modes, consistent with
legacy single/boolean grading. Scores are bounded to `0..P`, stored as integers; percentage/pass,
reports and certificate issuance continue through the existing attempt service. Rounded partial
credit may equal `P` for small weights while `isCorrect` remains false. No historical score is
recomputed when this migration runs or new question types are added.

`GET /assessments/:assessmentId/quiz` explicitly projects public definitions: matching left/right
items, ordering items, blank IDs and text policy. It never emits `correctPairs`, `correctOrder`,
`acceptedAnswers`, `correctAnswer` or `isCorrect`. Item presentation is shuffled deterministically
per learner even when question randomization is off; the ordering key is independent of display order.
Author preview runs the same grader and writes no attempt/progress/certificate. Completed result
detail includes the learner's typed `response`; `correctDefinition` is exposed only when the attempt
is completed **and** `showCorrectAnswers` is enabled. In-progress results never expose answer keys.

PR 388 supplies API and grading. The existing option-only taking/editor/preview forms display an
explicit unsupported-question state rather than interpreting a new type as a radio question or
starting a timed attempt. Their existing three option-based types continue unchanged. The seven-type
longread editor/reader integration and immutable question snapshots are described in PR 389 below; PR 388 grades
against the server's current persisted question, as existing standalone assessments do.

## Longread audio, video and approved embeds (PR 387)

The same file endpoints/pipeline now accept MP3 (`audio/mpeg`), WAV (`audio/wav`), MP4 (`video/mp4`) and WebM
(`video/webm`). The 50 MiB limit, 8 MiB buffered path, immutable file IDs, malware quarantine, ownership guards,
publication references and fresh entitlement checks are unchanged. Audio/video receive inline signed GETs with
their declared MIME, including range playback; attachments remain forced downloads. A media file cannot be used
as an image/poster/attachment or another media kind, including with an uppercase UUID. Video posters are owned
image references and are retained by snapshots/restore/cleanup like other files.

Known schema-version-1 blocks:

- `audio`: `{ fileId: uuid|null, caption: string }`.
- `video`, file source: `{ source: "file", fileId: uuid|null, poster: { fileId: uuid|null }|null, caption, width }`.
- `video`, direct source: `{ source: "url", url, poster, caption, width }`. URL must be HTTPS, without credentials,
  a non-default port, whitespace or markup, with an MP4/WebM path on a public-form DNS hostname; literal IPs and
  local/internal/test hostnames are rejected. Fragments are removed. This is a browser media URL, never an iframe.
  The server does not fetch the URL or resolve its DNS; this validation does not promise network reachability,
  redirect destinations, codec support or availability of a third-party resource.
- `embed`: `{ source: { provider: "youtube"|"vimeo", videoId }|null, caption, width }`. Width is an integer 10–100,
  caption at most 2000 characters. Null references/sources are draft placeholders and block publication.

`POST /lessons/:id/longread/embed/resolve` accepts strict `{ input: string }` (1–8192 characters), with
`lessonsCreate` and method-level lesson course scope, the existing document and organization flag. It accepts an
HTTPS YouTube/Vimeo link or one iframe with quoted attributes. The tokenizer rejects event handlers, `srcdoc`,
style/unknown/duplicate attributes, nested/multiple tags and executable/non-approved URLs. Requested iframe
permissions and URL parameters are discarded. The response is only `{ provider, videoId }`; neither raw HTML nor
an arbitrary iframe URL is saved. YouTube IDs are 11 URL-safe characters, Vimeo IDs 1–12 decimal digits. Source
hosts are matched exactly; lookalike suffixes, credentials and non-default ports are rejected.

The reader derives only `https://www.youtube-nocookie.com/embed/:id` or `https://player.vimeo.com/video/:id`.
External frames load after an explicit click, with `sandbox="allow-scripts allow-same-origin allow-presentation"`,
an explicit fullscreen/PiP/encrypted-media allowlist and a cross-origin referrer limited to the site origin. No
top navigation, forms, camera or microphone permissions are requested. A provider watch link remains available,
including when its frame fails; a loading timeout offers retry. External services may return error pages that the
application cannot inspect across origins. Uploaded/private assets continue to use the existing authorized URL
API; direct external URLs are public author-supplied references, outside private-storage access enforcement.

Audio offers play/pause, mute, volume, keyboard-operable seek, ±15 seconds and 0.75–2× speed shared by the audio
players of one open longread, including chapter changes. Shared speed is a local reading preference, not progress.
Video uses native controls, an optional owned poster, caption and width; unsupported/failed playback offers retry.
Signed URLs are renewed before starting playback when expired, or after an expiry-related media error, preserving
position and audio settings. There is no periodic source replacement during playback. Preview/resolution/control
actions do not create progress, attempts or certificates. Media does not count as chapter completion.

Post-scan inspection is bounded: MPEG Layer III frame headers after bounded ID3 skipping; RIFF/WAVE format and
data chunks (PCM/IEEE float); MP4 box bounds, video track handler, mdat and moov (at most 1 MiB); WebM doctype.
These checks reject signature-only probes and wrong containers and apply to buffered/multipart equally. They do
not decode/transcode files or certify every codec; browser playback errors remain visible. All existing scanner
failure cases stay fail-closed. No migration, new storage provider, upload size increase or permission role is added.

## Longread exercises and versioned final results (PR 389)

The top-level `exercise` block references a question from a test authored in this lesson or attached through a block placement in the same organization.
Authors can select that question or create/edit all seven types in the longread editor. If the lesson has no assessment,
the question writer creates a draft one using the existing assessment model. Image-option questions can be linked;
their options are edited in the existing test editor. Exercises are not allowed inside composite containers.

Content is strict: `questionId` (UUID, null allowed only as an unpublished placeholder), `mode` (`practice` default or
`graded`), `required` (true), `weight` (1–1,000,000 points, default 1), `hint` (≤2,000 characters), `maxAttempts` (1–100,
default 3), `passingScore` (0–100, default 70), `feedback` (`result` default or `answers`). Publication captures block IDs,
question texts/options/keys, scoring rules and parent test limits/thresholds into the immutable revision. The question/options/parent capture uses one PostgreSQL MVCC statement, including when the ordinary test API edits them concurrently. Missing,
deleted, invalid or foreign references produce `question_unavailable`; unpersistable total weights are refused.
Changing a bank question requires republishing, even if the document revision itself did not change. Restoring a version
clones its frozen assessments/questions/options into independent draft records; historical keys and attempts stay intact.

All routes retain the organization flag, authentication, role and existing course/instructor scope guards:

| Route under `/lessons/:id/longread` | Input / behavior |
| --- | --- |
| `GET /questions` | Author-only lesson assessment/question bank, including keys and optimistic question `updatedAt`. |
| `POST /questions` | Author-only `{ revision, question }`; typed definition/options, optional existing question/assessment IDs and `updatedAt`, parent `assessmentPassingScore` and nullable `assessmentMaxAttempts`. Locks the document and question, validates ownership and keys, increments draft revision. Stale data: 409. |
| `GET /exercises?version=N` | Learner's counters and last checked responses/results for unlocked blocks, plus final-test state. No keys before a check. |
| `POST /exercises/:blockId/attempts` | `{ version, requestId: UUID, expectedAttempt: 1..100, answer }`. Uses the shared assessment answer/grading contract and frozen version, never client scores or live draft keys. Returns current state, `acceptedAttemptId` and the original `acceptedResult` (including on replay). |
| `POST /exercises/:blockId/preview` | Author-only `{ revision, answer }`. Pure grading; no pin, progress, attempt, notification or certificate write. |
| `POST /exercises/finish` | `{ version, assessmentId }`; records the eligible final attempt and returns `{ attemptId, state }`. |

Submission locks the user's existing progress row. The namespace includes organization, learner, revision and block.
Same request ID/ordinal/answer replays the original accepted attempt; a different request ID for the same ordinal and
answer also replays it. A changed answer for an occupied ordinal or a reused request ID is 409. A stale/future version
is 409; foreign/hidden/locked blocks, missing entitlement or disabled features are 404. Exhausted block or parent test
budgets are 422. Counters and responses survive reload. The client serializes double clicks and preserves the request
key/answer across network retry; two tabs are serialized on the server. `feedback=result` returns score/pass information
and the learner's own response only; `answers` additionally releases the captured key after checking.

Every component response uses the existing `AssessmentAttempt`/answer records with `countsTowardResults=false`, including
practice. These rows never appear through generic attempts/results, managerial progress aggregates or certificate
eligibility. To finish a test, all visible required **graded** blocks of that assessment must have an answer; at least one
graded answer is necessary. The summary sums each block's best score, with unattempted optional blocks scoring zero.
Passing requires both the captured parent threshold and the per-block thresholds of all required graded blocks.
Practice does not contribute. A fingerprint of the selected best attempts makes repeated/concurrent finishes idempotent;
an improved set of best attempts can create another final result within the captured parent limit. Identical finishes
consume no slot. Practice remains available independently of the parent budget.

The final attempt uses the normal result/notification/certificate recording path; its notification links directly to the recorded result. Answer rows keep frozen question data;
results show the captured labels, option text, weights and keys (only per-block feedback opt-in), plus `longread:
{ lessonId, version }`. Assessment reports add `versions` with per-version counts and averages. Republish never recomputes
existing grades; a started learner stays pinned. The review page displays all seven response formats and links back to
the lesson. The editor's publish action requires a saved draft. Chapter/lesson completion gates remain PR 390: submitting
or finishing a test does not synthesize chapter completion or rewrite reading position.

## Longread Continue and server chapter progress (PR 390)

Top-level `continue` blocks use strict `{ mode: "free" | "answered" | "correct", minViewSeconds: 0..86400 }`,
with defaults `free` and 0. Multiple buttons are allowed in a chapter; composite containers do not accept them.
The editor exposes the condition and minimum time. Published revisions capture Continue IDs/settings just like exercises.

A button opens the following fragment of its chapter. The reader sends only the prefix through the first unaccepted
button; later questions/files/headings are absent, and exercise/file APIs retain that same access boundary. Conditions
inspect only visible exercises **above that button in the same chapter**, including practice: `answered` requires any
recorded response, `correct` requires a fully correct response (partial credit/passing threshold alone is insufficient).
An earlier correct response remains sufficient after later errors. Accepted buttons stay accepted; a wrong B never
revokes the accepted A. A later button cannot be posted before earlier buttons. `free` skips the answer condition but
still checks its minimum time and preceding file availability.

`POST /lessons/:id/longread/completion` accepts strict `{ version, chapter, blockId? }`, under the same authentication,
`lessonsRead`, course/instructor scope, organization flag and current entitlement as the reader. `blockId` accepts a
Continue action; omission completes the chapter. A missing/foreign/hidden block or inaccessible chapter is 404, a
changed version is 409, and unmet conditions are 422 with structured `reasons`. Client timestamps, elapsed time,
user IDs, scores or completion flags are rejected. The result is the updated reader document with `completion`.

The PostgreSQL progress-row lock serializes reads, bookmarks, Continue, exercise attempts and completion for a learner.
Chapter opening stores a database timestamp once. Minimum time means server wall-clock time since that opening,
including time away from the tab; it is not an assertion of attention. Reload/two tabs cannot reset or double the timer.
Completing requires all visible Continue actions, a response to every required exercise in the chapter, and available
referenced files. Replays retain completion timestamps and never add duplicate completed chapters.

For `requiredChapters=N>0`, the first N visible chapters are mandatory; 0 means all visible chapters. Hidden chapters
never count. Sequential order requires every preceding visible chapter to be completed. Free order allows optional
chapters out of order once required predecessors are completed. Both URL reads and position/completion APIs enforce
this policy; the old cursor frontier is only a bookmark and cannot grant access. Progress percentage is the fraction
of completed required chapters. A lesson becomes completed when that fraction is 100%; optional chapter completion
cannot change that timestamp. Assessment grades/certificates remain the separate PR 389 result contract.

Existing `Progress.longreadReadingState` JSON stores a `learning` map keyed by immutable version number. Each entry
contains chapter server timestamps, accepted Continue IDs and the exact checked public summary. No new table or DDL
migration is needed. New learners use the latest publication, started learners keep their pinned version; changing
publication never rewrites earlier chapter/assessment results. Pre-390 completed records for versions without Continue
blocks retain completion; merely visited chapters are never converted into completion. `POST /progress` refuses
longread lesson writes for every role: only the longread completion flow may compute that progress.

Reader responses add `completion: { version, percentage, completed, requiredCount, completedCount, chapters }`.
Chapter entries include anchor/title, required/access flags, completion timestamp, gate state and reasons
`unanswered`, `incorrect`, `exhausted`, `file_unavailable`, `time`, `locked`, `continue_required`. The reader shows
«Готово / Не завершено», reasons, chapter completion and refresh controls; waiting uses refreshed server state. Refresh and completion errors belong to the current lesson/version/chapter/preview scope only: navigating clears the previous error, and a late failed request cannot overwrite a newer successful refresh or the state of another chapter. This client-side recovery does not change server completion rules.
Author preview shows all content, bypasses Continue conditions explicitly, and never writes learning progress.

`GET /progress`, `GET /progress/:id` and `GET /reports/summary` project the same last server-checked summary as
`longread`, without internal timers or other version histories. Existing tenant, instructor/course and manager/team
filters remain. The admin report shows lesson, version and per-chapter reasons in an expandable full-width card below the table; CSV adds these fields when longread
rows are present and retains the ordinary export shape when absent. File-state changes appear after the next server
reader/check refresh; the persisted report is the same checked snapshot, not a second calculation.

### Checklist numbering (PR 423)

`Checklist.showNumbering` is a boolean, default `true`. POST `/checklists` and PATCH `/checklists/:id`
accept it; staff/learner checklist responses expose it. The settings editor saves/discards it with the
other sheet settings. The author’s “Groups and criteria” editor keeps its navigation numbers.

Copies and organization templates retain this flag. Assignment freezes it in `templateSnapshot`;
subsequent edits do not change an assigned/started session. Historical snapshots/templates without the
field read as `true`. A legacy instance with no snapshot keeps its existing live-template fallback.

Generated group/criterion prefixes are hidden when `false` in preview (including radio group accessible
names), learner filling, session conduct/overview, detailed report and PDF. The step heading says only
“Criterion”; answer counts and progress totals remain visible. Numbers typed into titles stay intact.
Visible session reports include `checklist.showNumbering`; `groups[].number` and `criteria[].number`
are empty strings when disabled. CSV/XLSX summary labels omit those prefixes too. Scores, ordering,
identifiers and permissions are unaffected. The shared label function controls generated prefixes;
filtering answered items never renumbers the sheet.

### Sheet pictures on the filled-in sheet (PR 437)

`Checklist.showSheetPhotos` is a boolean, default `true`. POST `/checklists` and PATCH `/checklists/:id`
accept it; every checklist and assignment response exposes it. The “Show images on the checklist” box sits in
the sheet-images block on the editor's main tab and is saved or discarded with the other sheet settings.

It is a display setting, not an access rule: the pictures stay in the editor and the files stay readable to
everyone who may see the sheet. It is not frozen in `templateSnapshot` (the pictures themselves are not
frozen either, PR 421), so changing it applies at once to assigned and already started sessions. With `false`
the preview, the observer's session screen and the employee's own pass do not draw the picture strip.
Copies and organization templates retain the flag; templates saved before it read as `true`.

### Employee result and point visibility (PR 426)

`Checklist.showPointsToLearner` is a boolean with default `false` in the database and creation schema;
PATCH is partial. The scoring panel saves/discards it with the other sheet settings (PR 417).
Copies and organization templates retain the flag. Assignment freezes it in `templateSnapshot`;
source edits do not rewrite assigned/started sessions. Historical snapshots without the field read
as `false`; instances without a snapshot use the existing live-sheet fallback.

Employee wire projection applies to `/checklist-instances/mine`, instance detail, free self-start,
answer/clear-answer/skip/photo mutations and explicit finish. Until completion it withholds point fields even if
the opt-in is on, and nulls aggregate percentage/verdict/scored. Once completed, percentage and
verdict are available; point fields are present only for an explicit frozen opt-in. When withheld,
`totalScore`, `maxScore`, criterion/result `points`, scale-level `score`/`points` and scoring `weight`
are **omitted**, including nested sheet/snapshot data. Answer identifiers, required-answer checks,
photos and explanations still work. Context values and feedback answers remain user content.
Client instance/scoring types therefore allow absent point values and a null unfinished result.

Session list/detail expose the frozen flag on `checklist.showPointsToLearner`; optional
`result.totalScore/maxScore` are supplied for completed opt-in results. JSON reports expose
`pointsVisible`; employee reports with `false` omit point fields recursively while keeping
percentages/verdicts. Employee PDF and CSV/XLSX summary cells follow that projection. Internal
calculation/report models retain scores so aggregation remains exact. Staff and assigned observers
keep their existing points in instance reads, reports, PDF and exports regardless of the employee flag.
Recalculation/event history cannot reveal numeric results before completion; staff history is unchanged.
Result notification/email copy and its metadata remain content-free (no result values or points).

The employee list/detail and preview show no numeric result before completion. Preview uses the
explicit Finish action from PR 424. Afterwards a scored sheet shows percentage and Pass/Fail; opting
in adds earned/maximum points. A sheet without points still shows only Completed. Observer conduct
is an authorized staff view and retains points. Stored scores, scoring formulas and access scopes
are unchanged.

## Course and user analytics (PR 473)

Read-only, available to `admin`, `manager` and `instructor`; the counting rules live in one module,
`apps/api/src/modules/reports/course-analytics.ts`.

- `GET /reports/course-analytics` is one row per course; `GET /reports/course-analytics/courses/:courseId` is the course
  report (a summary and a row per assigned user); `GET /reports/course-analytics/users/:userId` is the user report
  (a summary and a row per assigned course with the certificate).
- Query filters: `from`/`to` (by the date an assignment was made), `departmentId` with `includeDescendants`, `groupId`,
  `managerId` (users in groups that manager leads), `courseIds` (comma-separated). An invalid or reversed period is a
  validation error.
- Scope: an admin sees the whole organization; a manager only users of their team (the same
  `OrganizationAccessScopeService` scope as `/reports/summary`); an instructor only the courses they teach. A course or user
  outside the scope answers 404 with no title or numbers.
- Population: every user a course is assigned to directly, through a group or a department (with descendants when set);
  cancelled and deleted assignments are ignored; a user with progress but no assignment is not counted. Position
  requirements and self-enrollment are not counted.
- Completed means every published lesson is completed or the assignment is marked completed. Test result is by the best
  completed attempt (highest percentage) of each published test, only attempts with `countsTowardResults`:
  `passed` (all tests passed), `failed` (some tried test not passed), `pending` (not tried), `no_test`.
- Time (`durationMinutes`) is calendar time from the first action to completion, not active reading time; the answer says
  `durationBasis: "calendar"`.
- The read is capped at 5000 (course, user) rows; `truncated: true` says the cap was hit.

The course list answer (`GET /reports/course-analytics`) also carries `filterOptions` (departments for an admin; groups and
their managers inside the viewer's scope; none for an instructor) and `courseOptions` (the courses the viewer may read),
so the screen can fill its filters without reading the department or group lists, which a manager or instructor may not.

### Custom user field filters (PR 502)

Checklist overview, item analytics, manager analytics, their exports, course analytics and course exports, and
`GET /reports/summary` accept `fieldFilters`, a URL-encoded JSON array of up to ten `[fieldKey, value]` pairs.
Each condition intersects the current organization and viewer scope. List option keys, booleans, ISO dates and
numbers compare by normalized value. Searchable text compares by literal substring. Archived fields, unknown
fields, and fields hidden from the viewer produce the same 400 response. An administrator can use any active
field of a supported type. A manager can use active fields visible to managers. Export audit entries omit values.

The checklist overview and course analytics accept `groupByField` with one visible field key. The summary tables
return one row per checklist or course and normalized field value, and include rows for employees without a value.
The course and employee details and the results summary expose the selected field as a column. CSV and XLSX use the same rows and localized
field and list labels. The existing row limits also apply to grouped exports.

### Screens (PR 474)

«Аналитика курсов» is one screen per role over this API: administrator `/admin/results/courses` (under «Результаты»),
manager `/manager/reports/courses`, instructor `/instructor/courses/analytics`. Each has the course table, a course report
at `…/course/:courseId` and an employee report at `…/user/:userId`; the employee report is also linked from the
administrator's user list. Filters live in the address (`from`, `to`, `course`, `departmentId`, `groupId`, `managerId`).
A reversed period is shown as a validation message and no request is sent; 403 and 404 answers are shown as «нет доступа» and
«не найден». On a phone the secondary columns open under the row's «Подробнее» button.

### Export of course analytics (PR 475)

`GET /reports/course-analytics/export?view=courses|course|user&format=csv|xlsx` (plus `courseId` for `course`, `userId`
for `user`, and the same filters as the screen) returns `{ filename, sheetName, csv, rows, rowCount }`. Roles and scope are
those of the reads: the export calls the same operations, so a file never holds what the viewer cannot see, and a course
or user outside the scope answers 404 with no audit entry. Headers, result words (`Сдал` / `Не сдал`), sheet name and
the note on how time is counted are in the language of the user (ru, en, kk, zh); time is `hh:mm`, dates are in the
user's time zone. CSV cells starting with `=`, `+`, `-` or `@` get a leading apostrophe. The `xlsx` file is built in the
browser from the same rows (grey header, frozen first row, widths; text stays text, no formulas). More than 5000 rows, or a
read cut by the row limit, is a 400 asking to narrow the filters. Every export writes one `course_report.exported` audit
entry with the kind, format, row count and filter ids, never names or results.


## Assessment folders (PR 524)

Assessment lists and detail responses include `folderId` (null means root) and
`isLongreadExercise`. Assessments created by longread exercises stay at the root.
Attaching an existing assessment to a longread through a placement does not change
its origin. Moving a test between folders preserves its course, lesson and placements.
Tests created through the existing API start at the root.

The folder endpoints use `assessment.author` and derive the organization from the
authenticated request. The folder structure is shared among authors in that organization.
For course-scoped instructors, test counts and bulk test operations cover only assigned
courses. Folder removal and its preview return 403 if the subtree contains an active
test outside those courses. Foreign and deleted folders are treated as missing.

| Endpoint | Contract |
| --- | --- |
| `GET /assessment-folders` | Returns `{ folders, assessmentCount, rootAssessmentCount }`. The flat tree uses `parentId` and each row includes `id`, `name`, `createdBy`, timestamps, `childFolderCount`, direct `assessmentCount` and recursive `totalAssessmentCount`. Counts exclude soft-deleted tests. |
| `POST /assessment-folders` | Accepts `{ name, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }`. Omit the parent or pass null for the root. Returns the created folder. Access (PR 576): `visibleToStaff` (all employees), `accessRoles` (`manager`, `instructor`, `mentor`; emptied when `visibleToStaff` is true) and `sharedUserIds` (employees by name); with none of them only the creator and administrators see the folder. A folder closed to the caller, and the tests inside it, are not listed, and a direct request for it returns 404; a visible folder can be changed only by its creator or an administrator (403). |
| `GET /assessment-folders/share-candidates?search=` | Active staff of the organization a folder can be opened to by name: `[{ id, name }]`, at most 30. |
| `PATCH /assessment-folders/:id` | Accepts `{ name?, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }`. Omitted fields keep their values and a null parent moves the folder to the root. Returns the updated folder. |
| `GET /assessment-folders/:id/delete-impact` | Returns `{ folders, movedToRoot: [{ id, title }] }`, including the selected folder and all its descendants. |
| `DELETE /assessment-folders/:id` | Soft-deletes the subtree and returns the same impact shape, recalculated atomically. Its tests move to the root with their status, questions and attempts preserved. |
| `POST /assessment-folders/bulk` | Accepts `{ kind: 'folder' \| 'assessment', action: 'move' \| 'delete', ids, parentId? }`. Move requires `parentId` (null for root). Delete accepts no destination. |

Folder names are trimmed, 1–200 characters and case-insensitively unique among
active siblings (409 on conflict). Folders support five levels from the root.
Cycles and moves that would exceed the limit return 400.

Bulk accepts 1–100 UUIDs. The result is `{ action, kind, done, skipped, results }`,
with one result per distinct ID in input order. Done rows contain
`{ id, result: 'done' }` and folder deletions also include `impact`. Skipped rows
contain `{ id, result: 'skipped', reason }`. Reasons are `not_found`, `forbidden`,
`name_conflict`, `too_deep`, `cycle`, `already_in_folder`, `covered_by_parent`,
`longread_exercise` and `attempt_in_progress`. Ancestor deletions cover selected
descendants. Deleting tests explicitly uses the existing soft-delete rules,
including the check for an attempt in progress.

The assessment folder response also includes `color`. Create and update accept
`purple`, `green`, `blue`, `orange`, `pink` and `gray`. The default is
`purple`. Omitting color on update keeps the existing value.

### Library folders: courses and assignments (PR 581)

One folder tree per section: `scope` is `course`, `assignment`, `material` (PR 582) or `longread` (PR 550). Folders are stored in `library_folders`
(organization, scope, parent, name, colour). `Course.folderId` and `Assignment.folderId` are optional; a null
value means the root, so all existing courses and assignments stay in the root.

| Endpoint | Contract |
| --- | --- |
| `GET /library-folders?scope=` | Returns `{ folders, itemCount, rootItemCount }`. Each folder has `id`, `name`, `parentId`, `color`, `childFolderCount`, direct `itemCount` and recursive `totalItemCount`. |
| `POST /library-folders` | Accepts `{ scope, name, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }`. Returns the created folder. Access rules are the same as for `/assessment-folders` (PR 576); folders and their items that are closed to the caller are not listed or counted. |
| `GET /library-folders/share-candidates?scope=&search=` | Active staff a folder can be opened to by name: `[{ id, name }]`. |
| `PATCH /library-folders/:id` | Accepts `{ name?, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }` (rename, recolour, move, change access). |
| `GET /library-folders/:id/delete-impact` | Returns `{ folders, movedToRoot: [{ id, title }] }` for the folder and its subtree. For assignments the title is the course title. |
| `DELETE /library-folders/:id` | Soft-deletes the subtree. Its courses or assignments move to the root and are never deleted. |
| `POST /library-folders/bulk` | Accepts `{ kind: 'folder' \| 'item', action: 'move' \| 'delete', ids, parentId? }`, 1–100 ids. Delete is for folders only. Result rows follow the assessment folder bulk contract. |

Folder rules are shared with checklists and tests: names are unique among siblings without regard to case,
five levels at most, no cycles (400 for depth or cycle, 409 for a duplicate name).
`GET /courses` and `GET /assignments` accept `folderId` (a UUID, or `root` for items outside any folder).
`POST /courses` and `POST /assignments` accept `folderId`; a folder of another scope, another organization or a
deleted one answers 404. Moving a course or an assignment is done through the bulk route.

### Material library (PR 582)

A material may exist without a course (`CourseMaterial.courseId` is null), lie in a `material` folder (`folderId`) and be
connected to courses and lessons through `course_material_links` (one link per material and course, optional lesson).
A material created inside a course keeps that course as its own place; no data was moved and no link rows were created
for it, so old links and downloads work as before.

| Endpoint | Contract |
| --- | --- |
| `GET /material-library?folderId=` | Standalone materials of the organization (`folderId` is a UUID or `root`; omitted returns all, at most 500). Each row has the material fields, `folderId`, `courseId` and `usedIn: [{ courseId, courseTitle }]`. |
| `POST /material-library` | Accepts `{ title, kind, fileUrl?, description?, folderId?, slug? }` and creates a material without a course; the slug is generated when omitted. Administrators only (403 otherwise). A file is attached with the existing `POST /materials/:id/file`. |
| `GET /materials/:id/usage` | Returns `{ places: [{ courseId, courseTitle, lessonId, lessonTitle, own }] }`. The UI uses it to warn before deleting. |
| `POST /courses/:courseId/materials/connect` | Accepts `{ materialId, lessonId? }`. Creates or updates the link (404 for a foreign or missing material, lesson or course; 409 if the material already belongs to this course; 403 when an instructor tries to connect a material of another course). |
| `DELETE /courses/:courseId/materials/:materialId/connection` | Removes the link only; the material stays in the library (404 when not connected). |

`GET /courses/:courseId/materials` returns the course's own materials and the connected ones; a connected row has
`connected: true` and the `lessonId` of its link. `DELETE /materials/:id` also removes the links. Malware scan states,
storage keys and download rules are unchanged. Moving materials between folders uses `POST /library-folders/bulk`
with `scope: 'material'` (administrators only).

### Assessment author library (PR 526)

`GET /assessments/library` requires `assessment.author`. The response contains
`items`, `total`, `page` and `pageSize`. It accepts `search` (case-insensitive
title substring), `status`, `courseId` (UUID or `standalone`), `folderId`
(UUID or `root`), `mine=true`, and `attempts=with|without`. Omit the folder
filter to search all folders. The default page is 1 and the page size is 25
(maximum 100). Set `sort` to `createdAt`, `title`, `course`, `status`,
`questions`, `attempts`, `passRate` or `lastAttemptAt` and `direction` to
`asc` or `desc`. The default order is newest first, with the assessment ID
as a tiebreaker. The legacy `GET /assessments` response remains an array.

Each row includes its course title, active question count, results-eligible
attempt count (including attempts in progress), rounded pass rate among
completed eligible attempts (null if none), and latest eligible attempt start.
Instructor rows and attempts respect course scope. The same eligible attempt
predicate selects the with/without attempts filter. Older tests without a
recorded author are excluded by `mine=true`.

`POST /assessments/:id/copy` requires `assessment.author` and source course
access. It creates a draft owned by the caller with an independent slug, settings
and active questions and options. It preserves the source folder and course
and excludes attempts, assignment links, and placements. Copies of longread
exercises are regular tests without a longread lesson binding.

### Assessment editor (PR 527)

`GET /assessments/:id/editor` returns the assessment, its canonical questions,
a saved editor draft when present, placements, standalone assignments and
`hasAttempts` for the editor confirmation.
The route requires assessment author access and permission to read questions
and answer options at the applicable course scope.

`PATCH /assessments/:id/editor` accepts the last observed `revision` (the
assessment's `updatedAt`), an `action` of `save`, `publish`, `archive` or `draft`,
`confirmPublished`, and `content` with settings and ordered questions and options.
The route requires author, question edit and option edit access. On a published
test, `save` stores an author draft. `publish` validates the submitted
questions and applies their order and settings in one transaction. Updates to a
published test require confirmation. The `draft` action applies the content and
returns the test to draft status. A stale revision returns HTTP 409.

Publishing archives omitted questions and updates all course placements of the
test. Published longread exercises receive a new version, while reading sessions
already bound to a version stay on that version. The organization audit log
records the editor, changed setting names and added, modified or archived questions.
For published tests with attempts, direct question and option writes return 409
and changes must go through the editor confirmation.
Active attempts with a snapshot may finish against their saved questions while a
question-only edit is published. Changing assessment settings during an active
attempt, or publishing while a legacy active attempt lacks a snapshot, returns 409.

The learner draft start endpoint returns the questions from the attempt snapshot
without answer keys. Grading uses the same snapshot. Completed result detail
uses frozen questions, answers and result display settings where available.

PR 542 (soft co-editing): `POST /assessments/:id/editor/presence` is a heartbeat the open editor sends every 30 seconds (same access as opening the editor); it answers `{ editors: [{ userId, name, lastSeenAt }] }` with the other people who sent a heartbeat in the last 90 seconds, and `DELETE /assessments/:id/editor/presence` removes the caller's own heartbeat when the editor closes. The warning never blocks saving: the `revision` check of `PATCH /assessments/:id/editor` stays the guard and answers 409 to a stale revision, after which the page offers "Load changes". `GET` and `PUT /assessments/:id/co-authors` (body `{ userIds }`, up to 50 instructors of the organization) read and replace the co-authors; only the administrator and the author may call them, everyone else gets 403. A co-author may open and save the editor of that test whatever its course and sees it in the library.

PR 544 (feedback form of a test): `GET` and `PUT /assessments/:id/feedback` (editor access, as for `/assessments/:id/editor`) read and replace the form of the test: `{ enabled, title, thanks, required, questions }`. A question has an `id`, a `text`, `required` and a `type`: `stars` (1 to 5), `scale` (`max` 5 or 10), `yes_no`, `choice` (`options`, at least two, and `multiple`) or `text`; a form has at most 20 questions and an enabled form needs at least one. A survey (`mode: survey`) takes no form (400). Saving does not go through the editor draft and does not change the questions, the score or the attempts. `GET /assessment-feedback-templates` lists the templates of the organization; `POST` creates one from `{ name, description, form }`, `PUT /assessment-feedback-templates/:id` replaces it, `POST /assessment-feedback-templates/:id/copy` (`{ name }`) copies it with new question ids and `DELETE` removes it (soft). Applying a template to a test is a copy made by the client, so a later change of the template never changes a test. After a test the employee reads `GET /attempts/:id/feedback` (own attempt only; `{ enabled: false }` when there is no form, the attempt is still open or the test is a survey, otherwise `{ enabled: true, submitted, form }`) and sends `POST /attempts/:id/feedback` with `{ answers: { [questionId]: number | boolean | string | string[] } }`; an answer that does not fit its question or a missing answer to a required question is 400, a second send is 409. The answers are kept with the attempt, the employee and the form as the employee saw it, and never reach the score, the pass rate or the certificate. `GET /assessments/:assessmentId/feedback-report` (assessment-attempt read policy, team scope for managers) answers the report of the form apart from the analytics of the test: `{ assessment, enabled, respondents, average, questions: [{ id, type, text, answered, average, max, options: [{ key, label, count, percent }], texts: [{ attemptId, name, text }] }], byDate, byDepartment, rows }`; `byDate` and `byDepartment` hold counts and means only, `rows` names every person who answered with their answers.

PR 571 (report of one attempt): `GET /attempts/:id/report` answers the report of a finished attempt of a test (not of a survey): `{ attempt: { id, status, passed, score, maxScore, percentage, startedAt, completedAt, durationSeconds, correct, total, passingScore, number, of }, assessment, employee: { id, name, email, department }, organization: { name }, scoring, changedSince, questions: [{ id, number, type, title, text, points, score, status, options: [{ id, text, correct, selected }], rows: [{ index, label, given, expected, right }], comment }] }`. The numbers are the ones of the attempt itself, so they match the attempt list and the analytics. The questions come from the copy kept with the attempt (the test as the employee saw it); `changedSince` is true when the test was edited after the attempt. `scoring` is `all_or_nothing` or `partial`, the setting the attempt was scored with. `GET /attempts/:id/report/pdf?locale=en|ru|kk|zh` answers the same report as a PDF (A4, page numbers, organization and date in the footer). Both calls are open only to the administrator of the organization, the creator of the test (`createdBy`) and the instructors of the test's course; a manager, the employee and everyone else get 404, so a direct link tells nothing about the attempt. `GET` and `PUT /assessments/:id/creator` (`{ userId }`, an administrator or instructor of the organization, or `null`) read and change the creator of a test, for tests created before the field was filled in; only an administrator may call them (403 otherwise). `policy.multipleAnswerScoring` (`all_or_nothing`, the default, or `partial`) of a test makes a multiple-choice question that has the default scoring mode give the share of right choices minus the wrong ones (not below zero); a question whose author picked a mode of its own keeps it. It is read when the answers are graded, so attempts already saved are never recalculated.

`POST /assessments/:id/editor/preview` accepts editor content, question IDs and
answers and returns grades without recording an attempt. It requires author and
source course access. The author library exposes `hasUnpublishedChanges`.
Copying a test with a saved author draft uses that draft's content.

### Typed questions in the assessment editor (PR 528)

The editor writes the selected question type, its definition or choice options,
its scoring mode, and optional image references in the existing editor payload.
The standard taking screen sends `response` for defined questions and option IDs
for legacy choices, including existing option-based true/false questions.
Quiz and result views use the public definition to show response labels. Answer keys
in the result still require a completed attempt and enabled correct-answer feedback.

### Assessment settings (PR 529)

`POST /assessments` accepts an optional `policy`. `PATCH /assessments/:id/editor`
accepts the same object under `content.settings.policy`; publishing applies it together
with the questions. Question objects can include `correctFeedback` and
`incorrectFeedback`. New or changed limits are 1–10 attempts and 1–600 minutes.
An omitted limit remains unlimited and existing larger limits can be retained.

`policy` supports UTC ISO timestamps `opensAt` (inclusive) and `closesAt` (exclusive),
`cooldownHours` after completion, and `attemptPolicy` of `best`, `latest` or
`average`. Access and cooldown violations return HTTP 400. Each learner's result
uses completed attempts in the same placement. Averages are rounded to the nearest
percentage point. Result endpoints include `effectiveResult` alongside the individual
attempt score. Assessment-issued certificates store the passing result used at issuance.

`answerVisibility` is `never`, `submitted` or `last`. The last mode reveals keys
once the learner completes the configured number of attempts. On an unlimited test
the last mode keeps keys hidden. `showFeedback` independently controls feedback.
`incorrectAnswer` can reveal the key for a wrong answer `immediate`ly or in
the `review`, independently of the general answer visibility.

`oneQuestion` controls the presentation. `preventBacktracking` and immediate reveal
require sequentially locked answers. The learner starts or resumes with
`POST /assessments/:id/attempts/start` and sends `{ attemptId, answer }` to
`POST /assessments/:id/attempts/answer` for the current question. Retries return the
committed answer for that attempt. Final submission includes the attempt ID and uses
the locked answers. The optional placement
and standalone token query parameters follow the start endpoint. These settings apply
to standard test attempts. Longread exercises continue to use their versioned policy.

### Assessment question bank (PR 530)

Authors can search their organization's question bank with
`GET /question-bank?search=&folderId=&page=` (50 entries a page; the answer carries `total`, `page` and `pageSize`). Creating a folder, adding a question and
importing rows use `POST /question-bank/folders`, `POST /question-bank` and
`POST /question-bank/import`. The editor reads the workbook locally and submits
`{ folderId, rows: [{ row, content }] }`. The API returns the imported count and
the original worksheet row numbers whose question content failed validation.

`GET /question-bank/:id/usage` returns the assessments, courses and longreads
that use the question, plus a confirmation token. `PATCH /question-bank/:id`
requires `{ content, confirmation }` and returns HTTP 409 if the question or
its usage changed since confirmation. The shared edit updates the linked
questions and creates new published longread revisions where needed.

`POST /assessments/:assessmentId/question-bank/:id` attaches the question to
the assessment. `POST /questions/:id/detach-bank` keeps the current content as
a local question. Both routes apply the corresponding course resource scope.

`POST /assessments/:assessmentId/question-bank-sample` configures a folder and
sample size with `{ folderId, size }`. For a sampled assessment, the start
endpoint returns the fixed questions for that attempt with the answer keys
removed. The learner submits with the issued attempt ID. Grading and review
use the persisted question snapshot, including after bank edits.

### Manual review of short answers (PR 531)

A `short_answer` question definition accepts `manualReview: true`. Accepted
answers may be empty in this mode. When provided, the reference answers do
not affect the grade. The definition and point limit are frozen with each
submitted answer.

- `GET /assessment-reviews` lists pending answers visible to the caller, with
  optional `assessmentId` or `assessment` (title), `departmentId` or `department`
  (name), `dueBefore` (ISO timestamp), `answerId` and `after` (page cursor).
  The response returns `answers` and a nullable `next` cursor.
- `POST /assessment-reviews/:id` accepts `{ score, comment }`. The score is an
  integer from zero to the frozen question's point limit. The comment is plain
  text up to 4000 characters. The response returns the attempt status. A
  repeated decision or an answer outside the caller's write scope returns 404.
- A submitted attempt remains `pending_review` until every manual answer is
  graded. Pending attempts consume a retry and are excluded from final
  results and certificate issuance. Longread gates and test finalization
  wait for the pending component review. Finalization records the score and
  sends the employee a notification in the same transaction.
- Review is due 48 hours after submission. The background jobs worker checks
  hourly and sends one in-app reminder per overdue attempt to the author or
  an eligible reviewer. The reminder requires the configured jobs backend.

### Resuming learner assessments (PR 532)

The learner client starts or resumes a server attempt with
`POST /assessments/:id/attempts/start?draft=true`, including for untimed tests.
The response carries saved responses in `lockedAnswers`. For editable tests,
`POST /assessments/:id/attempts/answer` replaces the draft response for one
question, accepts partial matching and ordering responses, and accepts
`{ questionId, clear: true }` to clear a response. For tests that lock answers,
the endpoint still commits in order and applies the configured feedback policy.

The client submits using the attempt ID. Repeating a completed submission
returns the same attempt. At the time limit the client looks up the same
attempt with `draft=true&resume=<attemptId>`, which finalizes an expired
attempt on the server. The lookup is scoped to the caller and placement.

### Assessment materials (PR 537)

The assessment description, question and answer option accept an optional nullable `material` field in the editor API. The question and option fields also apply to question bank and longread exercise writes. The field contains a JSON-encoded record. A `link` write accepts `url` (an HTTPS address or one iframe), `caption` and `alt`. The server stores a canonical URL, provider and identifier. An image uses `kind: "file"` and an opaque `fileId`, with the same optional text fields. A null clears the attachment. Legacy image URLs remain supported. Question and option materials are copied into attempt and longread snapshots.

The learner browser embeds YouTube, Vimeo, Google Drive file previews, OneDrive embed URLs with a resource ID and SharePoint `embed.aspx` URLs with a file identifier. Other HTTPS addresses, including provider share links without a usable embed ID, open in a new tab. Private files require the provider's own sharing permissions or sign-in. Every embedded link also has a new-tab action. The server does not fetch author-supplied URLs, except for the guarded link preview of a longread (PR 556).

Authors can send multipart `file` data to `POST /api/v1/assessment-images` or list organization images with `GET /api/v1/assessment-images` using the returned `nextCursor` for the next page. Upload requires a validated JPEG, PNG, GIF or WebP up to 8 MiB. `GET /api/v1/assessment-images/:id` issues a short-lived read URL for a known image ID in the authenticated user's organization. Image IDs belong to the organization's reusable library. `GET /api/v1/assessment-images/:id/content` returns the image bytes for authors (`assessment.author`, organization-scoped, `private, no-store`) so the browser image editor can draw it on a canvas; the editor saves the result as a new image through the same upload route, and a `kind: file` material may carry `originalId`, the image it was edited from, so the author can restore it.

Local audio and video uploads remain disabled. Enabling them requires reviewing the API and nginx limits (currently 8 MiB and 9 MB), object storage and streaming delivery, MIME and signature checks, `media-src`, storage capacity and the file renderer.

### Assessment presentation (PR 538)

`POST /assessments` and the editor's `content.settings` accept an optional `presentation` object with `titleScreen`, `finalScreen` (`results`, `message`, or `none`), `completionMessage`, and `theme`. Explicitly disabling the title screen requires a null or omitted time limit. The final mode controls the screen after submission. The attempt and its score still feed progress and reports. When an older editor response carries `presentation: null`, saving it treats that value as omitted.

`PATCH /assessments/default-theme` lets an administrator save the default theme for new tests in their organization. The theme accepts an optional six-digit hexadecimal `accent` and optional `headingFont` and `bodyFont` values from `system`, `arial`, `georgia`, and `verdana`.

## Longread interactions and chapter feedback (PR 597)

- `POST /longreads/:id/interactions` records a batch for standalone reading. `POST /lessons/:lessonId/longread/interactions` uses the course placement. Both require reading access and a chapter already opened in the pinned version. The strict schema takes a random tab token, an increasing batch number, the version, chapter and optional language, up to 60 active seconds, the last block and up to 100 counters. Allowed events are `opened`, `clicked`, `flipped`, `marker`, `step` and `animation`. There are no account identifiers, answer values, questions or reader notes in the telemetry. A successful batch returns `204`. Replaying its number does not add to the totals.
- Existing analytics and XLSX export apply the place and language filters to active chapter time, block opens and actions, and last blocks of unfinished sessions. An exit appears after 30 minutes of inactivity and is shown for up to 30 days. Managers see aggregates from the groups they currently manage, using the reader's active group memberships at collection time. Instructors' course placements follow the same scope as the existing analytics.
- `GET/PUT /longreads/:id/chapter-feedback` and the corresponding `/lessons/:lessonId/longread/chapter-feedback` return the signed-in reader's own feedback for the chapter and place. The rating is `useful` or `unclear`. A question is optional and limited to 500 characters. Once sent, its text remains fixed. The author receives an in-app notification when the question is first saved.
- `GET /longreads/:id/analytics/feedback` is paginated and filters by place and language. `PUT /longreads/:id/analytics/feedback/:feedbackId/reply` saves one author reply of up to 500 characters and sends it to the reader as an in-app notification. These two routes use the existing `longread.edit` permission and authoring scope. Reader routes use `longread.read`. Managers with authoring access remain team-scoped. Workbook sheets contain interaction aggregates and the existing analytics, while personal feedback stays in the feedback inbox.
- A daily job removes interaction totals older than 365 days, session positions after 30 days and feedback with its notifications 365 days after the last change.

## Longread templates (PR 598)

- `GET /longreads/templates?language=ru|en|kk|zh` returns `builtIn` (ready-made templates in the requested language: id `builtin:<name>`, name, description, accent, icon, chapter count, up to 8 chapter titles, a text preview of up to 160 characters) and `organization` (the templates of the caller's organization, newest first, each with `canDelete`). Ready-made templates are code data and have no table.
- `POST /longreads` accepts `templateId` and `language` next to the title and folder. The longread gets the chapters, blocks, settings and look of the template with new chapter, block and anchor identifiers. It keeps no link to the template. An unknown, deleted or foreign template answers `404`.
- `POST /longreads/:id/template` saves the draft of a longread as an organization template (`name` up to 120 characters, optional `description` up to 500, `language` of the note placeholders). Whoever may edit the longread may save. A template holds no files, tests, results, progress, other language versions or cover: a block with a file or an exercise becomes a note in the author's language, a `continue` block that needs a test becomes a free one, and the settings drop translations, grading and custom fonts. Files are never copied. The limit is 200 templates per organization (`409`, code `longread_templates_limit`).
- `DELETE /longreads/templates/:templateId` soft-deletes a template; the administrator may delete any, an instructor only their own. Longreads made from it stay as they are. All four routes use the same permission as creating a longread (`lessonsCreate`) and are audited as `longread.template_saved` and `longread.template_deleted`.


## Offline longread chapters (PR 602)

- `GET /lessons/:id/longread/files/:fileId/offline-content` streams media from a course chapter. `GET /longreads/:id/files/:fileId/offline-content` handles standalone reading. Both accept `version`, `chapter` and optional `language`. The file must have passed scanning and be referenced by the visible chapter content or reader settings of the pinned version. Responses carry `Cache-Control: private, no-store`.
- Both reader `PUT …/position` routes accept optional `scrollFraction` from 0 to 1. Offline replay supplies `offline.userId` and `offline.occurredAt` in Unix milliseconds. The server matches the user to the session and compares position timestamps under the progress row lock. Ordinary reads retain the language used for analytics, and an older offline position preserves the current position and language.
- Replay with `offline.complete: true` uses the existing chapter completion rules. A repeated completion preserves its first completion time. Progress resets invalidate older offline events. The replay cannot submit exercises or pass a Continue gate.

## Changelog for administrators (PR 603)

- `GET /changelog` (administrator only, role policy `changelogRead`) returns `{ items }`: the entries of `CHANGELOG.md`, newest first, each as `{ pr, section, title, texts: { ru, en, kk, zh } }`. `section` is `Added`, `Changed`, `Fixed` or `Security`; `pr` is the pull request number or range as written in the file. The server returns all four languages and the page "What's new" (`/admin/whats-new`) shows the language of the interface; an unknown language falls back to Russian.
- The file is part of the API image (`COPY CHANGELOG.md` in `apps/api/Dockerfile`, next to `dist`); `CHANGELOG_FILE` overrides the path. It is read once per process. An entry that is not in the documented format or lacks a language is skipped, so the page never shows half of an entry. When the file is missing the list is empty.
- The format (heading `## PR <number or range> · <section> · <title>` and one `- RU|EN|KK|ZH · text` line per language) and the ban on personal data and keys are checked in CI by `scripts/changelog.test.mjs`.

