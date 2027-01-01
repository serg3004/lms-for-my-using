# Architecture and Module Boundaries

> **Status:** `CURRENT` decision/explanation.
>
> **Implementation authority:** current code/config. This document defines stable boundaries and extension rules; it does not maintain a hand-written inventory of modules, routes, roles, or entities.

## Architecture baseline

The project uses a modular-monolith-first architecture:

- API: NestJS + TypeScript;
- Web: React + Vite + TypeScript;
- database: PostgreSQL with Prisma schema/migrations;
- workspace/package manager: pnpm workspaces;
- tenant boundary: organization scope;
- reusable UI foundation: the repository's custom CSS/tokens/shared React primitives, per [`ADR_DESIGN_SYSTEM.md`](./adr/ADR_DESIGN_SYSTEM.md).

These are architecture decisions. Current versions, wiring and implementation details must be read from package manifests and code.

## Canonical implementation owners

| Concern | Canonical owner / derived view |
| --- | --- |
| API bootstrap and module wiring | `apps/api/src/main.ts`, `apps/api/src/app.module.ts` |
| Derived AppModule inventory | [`../generated/MODULES.md`](../generated/MODULES.md) |
| API domain code | `apps/api/src/modules/*` |
| API common concerns | `apps/api/src/common/` |
| API config | `apps/api/src/config/` |
| Database model | `apps/api/prisma/schema.prisma` |
| Web route/page composition | `apps/web/src/app/` |
| Web shared code/API wrappers | `apps/web/src/shared/` |
| Web localization | `apps/web/src/i18n/` |
| Web styling | `apps/web/src/styles/` |

Folders of courses and assignments (PR 581) live in one `library-folders` module keyed by a `scope`; other sections with folders (checklists, tests) keep their own modules and share only the folder rules in `apps/api/src/common/`.

Projects of «Учебные материалы» (stage 27.14) live in their own `material-projects` module (imports only `AuthModule` and `DatabaseModule`). A record points at a course, test, checklist or longread by `refType` + `refId` with no foreign key and no import of those modules: the existence and the current title are read from the tables of the same organization.

Workplace QR codes and the check map (stage 27.18) live in the `workplaces` module (imports only `AuthModule` and `DatabaseModule`; the audit service is global; `reports` uses it through `workplaces/public.ts` only for the count of out-of-zone checks on the administrator's home page). A workplace points at a checklist, course or longread by `kind` + `targetId` with no foreign key and no import of those modules: existence and title are read from the tables of the same organization, and the map reads `ChecklistLocationCapture` rows the same way.

«Отменить» (stage 28.7) lives in the `undo` module (imports only `AuthModule` and `UploadModule`; `AppModule` wires it, other modules use `undo/public.ts`). A route marked `@Undoable(rule)` is wrapped by its interceptor: the rows the deletion is about to change are read before it and returned in `x-undo-id`; stored files stay until the ten minutes are over. The module reads and writes the tables named in its rules and imports no domain module.

Account spaces (stage 27.21) live in the `accounts` module (imports only `AuthModule` and `DatabaseModule`; the audit service is global). A space is an `Organization` of the same `Account`; the module reads and writes only organizations of the caller's account and creates a space's first administrator through `UsersService.createUser`. Switching spaces belongs to `auth` (`AuthService.switchOrganization` and `auth/account-switch.ts`, exported through `auth/public.ts`), because it starts a session; `organizations` creates the account and its owner identity when an organization is registered.

Access to one object, notes and history (stage 27.15) live in the `object-access` module (imports only `AuthModule` and `DatabaseModule`, exports `ObjectAccessService`, `ObjectAccessGuard` and `ObjectAccessListInterceptor`). The modules of courses (through `course-access`), longreads, checklists, assessments and departments import it to check the level of a person on their own routes; it imports none of them: the existence of an object is read from the tables of the same organization.

Practical work of learners (stage 28.5) lives in the `work-submissions` module: it owns `work_submissions`, stores files through `UploadService` and takes the reviewer's data scope from the public entry points; accepting a work completes the lesson in the same transaction. Manual assignment progress is a second controller and service of the `assignments` module.

The `changelog` module (PR 603) only reads `CHANGELOG.md` and serves it to administrators; it owns no table and calls no other domain module.

The generated module inventory is deterministic and CI-checked; it is not a new authority over `AppModule`.

## API boundaries

A domain module should own its controllers, services, request validation and module-specific tests. Create a new module only when a distinct lifecycle/responsibility does not fit an existing owner.

Preferred dependency direction:

```text
controller -> service -> Prisma/database
controller -> request schema validation
guard/decorator -> common/auth policy
```

Avoid business/database logic in controllers, private-service coupling across unrelated domains, duplicated role checks and unreviewed raw SQL. New API modules must be wired explicitly in `AppModule`.

A module that validates untrusted input into a server-owned snapshot before a separate, single-use commit step (a preview → commit workflow) is not a new architectural pattern: it still follows `controller -> service -> Prisma/database`, with the snapshot persisted and re-validated by the service layer rather than trusted from the client at commit time.

The `longreads` module (PR 381) owns longread documents, the block registry and the organization flag check; the lessons module reaches it only through `longreads/public.js` (`LongreadsService.ensureEnabled`/`createForLesson`, called inside the lesson-creation transaction) and never touches its tables. The dependency points one way: longreads does not import lessons.

Lessons after a mistake (stage 28.11): the rules live in `apps/api/src/common/remediation.ts`, called inside the transaction that records a failed attempt or a finished check. When a standalone longread is read to the end, `longreads` calls `RemediationRecheckService` through `checklists/public.js`; the repeat of a check needs the assignment rules of that module, which imports nothing from `longreads`.

## Database boundary

`apps/api/prisma/schema.prisma` and migrations are the repository authority for database structure. Runtime database access should go through Prisma. Schema/migration changes require explicit migration scope and review with affected services, validation, tests and docs.

Operational migration/backup procedure: [`../runbooks/MIGRATION_BACKUP_POLICY.md`](../runbooks/MIGRATION_BACKUP_POLICY.md).

## Web boundary

`apps/web/src/app/` owns top-level routes/pages and page-level behavior. `apps/web/src/shared/` owns reusable UI, API client primitives/domain wrappers and cross-page helpers. `apps/web/src/i18n/` owns translations; `apps/web/src/styles/` owns styling primitives and global styles.

Preferred direction:

```text
app page -> shared/api domain wrapper
app page -> shared UI/helpers
shared/api domain wrapper -> shared api client
```

Do not move one-off page state into shared code prematurely or introduce a new UI framework without a separate architectural/dependency decision.

## API contract boundary

Runtime OpenAPI plus controllers are the HTTP surface authority. Human semantics/invariants live in [`../contracts/API_CONTRACTS.md`](../contracts/API_CONTRACTS.md); generated API navigation lives in [`../generated/API_INDEX.md`](../generated/API_INDEX.md).

Public path/method/request/response changes must update affected runtime metadata/tests/client/docs review in the same logical PR.

## RBAC boundary

Backend policy/guard enforcement is security authority. Frontend route visibility is UX, not authorization. Current policy inventory is derived in [`../generated/RBAC.md`](../generated/RBAC.md); human semantics are in [`../contracts/API_RBAC_MATRIX.md`](../contracts/API_RBAC_MATRIX.md).

AI layer: the `ai` module (PR 560) owns `organization_ai_settings` and `ai_request_logs`, the provider interface (`AI_PROVIDER`: `off` by default, `test` outside production) and the one door for AI requests (consent, allowed function, limits, journal of counts only). Other modules never call a provider directly and never store what it returns; they reach it only through `ai/public.js` (`AiService`). No module imports `ai` yet; PR 586, 596 and 590–591 will connect their functions to it.

Custom roles: the `custom-roles` module (PR 480) owns the role tables and their data operations. The effective-rights calculation and the per-request lookup live in `auth` (`effective-permissions.ts`, `effective-permissions.loader.ts`, `custom-role-access.ts`, `access-scope.ts`) because `RolesGuard` needs them and `custom-roles` already depends on `auth`; the reverse import would be a cycle. Other modules never read the role tables.

Custom user fields: the `user-fields` module (PR 499) owns `user_field_definitions` and `user_field_values`, the type rules and the per-field visibility rules. The `users` module (create, update, import, list search, own profile) calls it only through `user-fields/public.ts` (`UserFieldsService`, `validateFieldValues`, `fieldAuditMetadata`) and writes values inside its own transactions. In PR 502, `reports` and `checklists` use the same public entry point for analytics predicates and report columns. The `user-fields` module owns field visibility checks and value reads, and each caller owns its report population and resource scope. API bootstrap configures request logging to omit custom-field filter values.

Authorization changes require negative and positive tests at the owning layer.

Assignment rules: the `assignment-rules` module (stage 27.9) owns `assignment_rules`, their courses, the per-person grants and the run log. The `users` and `department-memberships` modules call it only through `assignment-rules/public.ts` (`applyRulesAfterChange`) after a person is created, added to a department or moved; the call never fails the caller. The module reads people and departments through Prisma and the public entry points of `departments` (`getSubtreeDepartmentIds`) and `groups` (`matchGroupRule`), and creates ordinary assignments with `source = 'rule'`.

Background job monitor: the `job-monitor` module (stage 28.20) is the only administrator-facing door to failed work. It reads the queue through `background-jobs/public.ts`, set-aside events through `outbox/public.ts` and the file comparison through `course-materials/public.ts`. None of the three depends on it, so the queue itself stays free of HTTP and of business modules.

## Testing and change placement

Use the narrowest meaningful test for the changed layer. Cross-layer contract changes may legitimately touch API + Web + Prisma, but unrelated refactors should remain separate.

Refactor when duplication causes a concrete defect/test gap or a boundary actively blocks safe implementation. Do not move files solely for aesthetics, introduce a new architecture pattern without project-wide need, or use docs-only work to change runtime behavior.

## Documentation rule

This document intentionally contains no hand-maintained module inventory. Any fact that can be deterministically derived from code belongs in `docs/generated/` and remains protected by generation + clean-diff CI.
