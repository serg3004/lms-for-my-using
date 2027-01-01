# Контракты областей

> **Статус:** `CURRENT`. Здесь у каждой области API короткий контракт: состояния, правила, ошибки, права. Подробности, которые уже описаны в [`API_CONTRACTS.md`](../API_CONTRACTS.md) (файлы в [`api/`](../api/)), переносятся ссылкой, а не копией. Поля и связи: `apps/api/prisma/schema.prisma` и [`DOMAIN_MODEL_MAP.md`](../DOMAIN_MODEL_MAP.md); маршруты и схемы: рантайм OpenAPI и контроллеры; права по ролям: [`API_RBAC_MATRIX.md`](../API_RBAC_MATRIX.md).

Правило проверяется тестом `scripts/area-contracts.test.mjs`: каждый каталог `apps/api/src/modules/<имя>` назван в таблице ниже ровно один раз, контракт короче 150 строк, в нём есть таблицы состояний, ошибок и прав, названия политик и их роли совпадают с `apps/api/src/modules/auth/roles.ts`, а строки контракта не повторяют строки `docs/contracts/api/`.

## Модули и контракты

| Модуль | Контракт |
| --- | --- |
| `courses`, `lessons`, `course-materials`, `course-access`, `course-prerequisites`, `position-courses` | [`courses-lessons.md`](./courses-lessons.md) |
| `progress`, `certificates`, `learner-dashboard` | [`learning-progress.md`](./learning-progress.md) |
| `assessments`, `assessment-questions`, `assessment-attempts` | [`assessments.md`](./assessments.md) |
| `assignments`, `assignment-rules`, `learning-targets`, `work-submissions` | [`assignments-targets.md`](./assignments-targets.md) |
| `notifications`, `outbox`, `background-jobs`, `job-monitor` | [`notifications-delivery.md`](./notifications-delivery.md) |
| `departments`, `department-memberships`, `department-managers`, `positions`, `reporting-lines`, `manager`, `manager-team-scope`, `organization-access-scope`, `org-structure-admin`, `org-external-references`, `groups` | [`org-structure.md`](./org-structure.md) |
| `users`, `memberships`, `user-fields`, `organizations`, `employee-card`, `accounts` | [`users-accounts.md`](./users-accounts.md) |
| `custom-roles`, `audit-log` | [`access-audit.md`](./access-audit.md) |
| `reports` | [`reports-analytics.md`](./reports-analytics.md) |
| `library-folders` | [`library-folders.md`](./library-folders.md) |
| `material-projects` | [`material-projects.md`](./material-projects.md) |
| `object-access` | [`object-access.md`](./object-access.md) |
| `workplaces` | [`workplaces.md`](./workplaces.md) |
| `undo` | [`undo.md`](./undo.md) |
| `ai` | [`ai-layer.md`](./ai-layer.md) |

## Модули, у которых контракт уже есть в другом месте

| Модуль | Где контракт |
| --- | --- |
| `auth` | [`AUTH_SESSION_STORE_DESIGN.md`](../AUTH_SESSION_STORE_DESIGN.md), [`AUTH_TOKEN_REVOCATION.md`](../AUTH_TOKEN_REVOCATION.md), [`PASSWORD_RESET_STATUS.md`](../PASSWORD_RESET_STATUS.md), [`api/core.md`](../api/core.md) |
| `checklists` | [`api/checklist-sessions.md`](../api/checklist-sessions.md), [`api/checklist-sheets.md`](../api/checklist-sheets.md), [`api/checklist-observers.md`](../api/checklist-observers.md), [`api/checklist-analytics.md`](../api/checklist-analytics.md), [`api/checklist-reliability.md`](../api/checklist-reliability.md) |
| `longreads` | [`api/longreads.md`](../api/longreads.md) |
| `upload` | [`STORAGE_UPLOAD_STATUS.md`](../STORAGE_UPLOAD_STATUS.md) |
| `changelog` | [`api/admin.md`](../api/admin.md) |

## Исключения: модули без контракта области

| Модуль | Причина |
| --- | --- |
| `health` | Технические маршруты `GET /health`, `/health/live`, `/health/ready` для оркестратора: состояний, прав и бизнес-правил нет. Проверки описаны в [`RELEASE_GATE.md`](../../runbooks/RELEASE_GATE.md) и [`OBSERVABILITY.md`](../../runbooks/OBSERVABILITY.md). |
| `openapi` | Отдаёт рантайм-описание API (`GET /openapi`, устаревший маршрут): сам является источником схем, своих данных и состояний не имеет ([`API_CONTRACTS.md`](../API_CONTRACTS.md), раздел «Current API authority»). |
