# Organization structure

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Organization import and history, external references (HRIS/SCIM).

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

## Start-page backgrounds (PR 617)

The sign-in, activation and badge sign-in pages may carry a picture of the organization. The pictures live in `OrganizationTheme.settings.startBackgrounds` (`all`, `login`, `activate`, `badge`, each `{ objectKey, mimeType }`, plus `dim`, an integer 0..80, default 45) and are server-managed: `PATCH /organizations/:id/theme` never changes them (a theme saved from the page keeps them), and `DELETE /organizations/:id/theme` removes the stored objects together with the settings.

- `POST /organizations/:id/start-backgrounds/:page` (multipart `file`, `page` is `all`, `login`, `activate` or `badge`; PNG, JPEG or WebP, checked by content) stores the picture under `organizations/<org>/start-backgrounds/<uuid>` and deletes the previous one of that page. `DELETE` on the same path removes it. `PATCH /organizations/:id/start-backgrounds` with `{ dim }` (strict) saves the dimming. Rights are those of the theme (`themeSettingsWrite`, own organization only). The answer is `{ themeSettings }` with `startBackgrounds` resolved for the administrator: only the pages that have their own picture are filled (`all` is shown separately).
- `GET /organizations/start-pages?organization=<id or slug>` is public (no session; the sign-in page asks it while the person types the organization) and answers `{ all, login, activate, badge, dim }` with short-lived presigned addresses, where a page without its own picture takes `all`. An unknown or removed organization gets the same answer with empty pictures, so the route does not show which organizations exist. It carries no passwords, names or counts. The page ignores a failed request and keeps its plain look.
