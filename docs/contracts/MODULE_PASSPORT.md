# Паспорт модуля API

> **Статус:** `CURRENT`. Один модуль API = одна строка: область карты, контракт, термин глоссария, наблюдаемость. Проверяет `scripts/module-passport.test.mjs` (входит в `pnpm docs:consistency:test`): новый каталог в `apps/api/src/modules` без строки здесь, с несуществующей областью, ссылкой, термином или метрикой делает CI красным.

## Как заполнять строку

- **Область** — номер раздела в [`DOMAIN_MODEL_MAP.md`](./DOMAIN_MODEL_MAP.md), к которому относятся модели модуля, либо `нет: причина`, если своих моделей у модуля нет.
- **Контракт** — файл относительно `docs/contracts/` (контракт области, документ в `api/` или решение), он должен быть назван в строке «Контракт области:» этой области карты или в [`areas/README.md`](./areas/README.md) для этого модуля.
- **Термин** — жирный термин из [`GLOSSARY.md`](./GLOSSARY.md) (достаточно части, например `Lesson / Урок`).
- **Наблюдаемость** — `lms_*` метрика из таблицы [`OBSERVABILITY.md`](../runbooks/OBSERVABILITY.md) либо `HTTP`, если у модуля есть контроллер и его нагрузку показывает `lms_http_requests_total`, либо `нет: причина` для модуля без маршрутов и без своей метрики.

## Модули

| Модуль | Область | Контракт | Термин | Наблюдаемость |
| --- | --- | --- | --- | --- |
| `ai` | 12 | [`areas/ai-layer.md`](./areas/ai-layer.md) | AI layer / AI-слой | `HTTP` |
| `assessment-attempts` | 8 | [`areas/assessments.md`](./areas/assessments.md) | Attempt / Попытка | `lms_assessment_attempts_total` |
| `assessment-questions` | 8 | [`areas/assessments.md`](./areas/assessments.md) | Question type / Тип вопроса | `HTTP` |
| `assessments` | 8 | [`areas/assessments.md`](./areas/assessments.md) | Assessment / Тест | `HTTP` |
| `assignment-rules` | 6 | [`areas/assignments-targets.md`](./areas/assignments-targets.md) | Assignment rule / Правило автоназначения | `HTTP` |
| `assignments` | 6 | [`areas/assignments-targets.md`](./areas/assignments-targets.md) | Assignment / Назначение | `HTTP` |
| `audit-log` | 12 | [`areas/access-audit.md`](./areas/access-audit.md) | Audit log / Журнал аудита | `HTTP` |
| `auth` | 2 | [`AUTH_SESSION_STORE_DESIGN.md`](./AUTH_SESSION_STORE_DESIGN.md) | Session / Сессия входа | `lms_auth_login_protection_total` |
| `background-jobs` | 11 | [`areas/notifications-delivery.md`](./areas/notifications-delivery.md) | Background job / Фоновая задача | `lms_background_jobs_total` |
| `certificates` | 6 | [`areas/learning-progress.md`](./areas/learning-progress.md) | Certificate / Сертификат | `HTTP` |
| `changelog` | нет: журнал изменений читается из файла CHANGELOG.md, своих таблиц нет | [`api/admin.md`](./api/admin.md) | Changelog / Что нового | `HTTP` |
| `checklists` | 9 | [`api/checklist-sessions.md`](./api/checklist-sessions.md) | Checklist instance / session | `HTTP` |
| `course-access` | 5 | [`areas/courses-lessons.md`](./areas/courses-lessons.md) | Course access / Доступ к курсу | нет: только политика и guard без маршрутов, решения видны в HTTP-метриках вызывающих модулей |
| `course-prerequisites` | 7 | [`areas/courses-lessons.md`](./areas/courses-lessons.md) | Course prerequisite / Предпосылка курса | нет: сервис без собственных маршрутов, решения видны в HTTP-метриках курсов и прогресса |
| `course-materials` | 7 | [`areas/courses-lessons.md`](./areas/courses-lessons.md) | Course material / Материал курса | `HTTP` |
| `courses` | 5 | [`areas/courses-lessons.md`](./areas/courses-lessons.md) | Course / Курс, Lesson / Урок | `HTTP` |
| `custom-roles` | 4 | [`areas/access-audit.md`](./areas/access-audit.md) | Custom role / Своя роль | `HTTP` |
| `department-managers` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Department manager / Руководитель подразделения | `HTTP` |
| `department-memberships` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Department membership / Членство в подразделении | `HTTP` |
| `departments` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Department / Подразделение | `lms_org_department_tree_query_duration_seconds` |
| `employee-card` | 1 | [`areas/users-accounts.md`](./areas/users-accounts.md) | Employee card / Карточка сотрудника | `HTTP` |
| `groups` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Group / Группа | `HTTP` |
| `learner-dashboard` | 6 | [`areas/learning-progress.md`](./areas/learning-progress.md) | Learner dashboard / Кабинет ученика | `HTTP` |
| `learning-targets` | 6 | [`areas/assignments-targets.md`](./areas/assignments-targets.md) | Learning target / Адресат назначения | `lms_org_learning_target_resolution_duration_seconds` |
| `lessons` | 5 | [`areas/courses-lessons.md`](./areas/courses-lessons.md) | Course / Курс, Lesson / Урок | `HTTP` |
| `library-folders` | 7 | [`areas/library-folders.md`](./areas/library-folders.md) | Library folder / Папка библиотеки | `HTTP` |
| `work-submissions` | 6 | [`areas/assignments-targets.md`](./areas/assignments-targets.md) | Work submission / Практическая работа | `HTTP` |
| `workplaces` | 9 | [`areas/workplaces.md`](./areas/workplaces.md) | Workplace / Рабочее место | `HTTP` |
| `accounts` | 1 | [`areas/users-accounts.md`](./areas/users-accounts.md) | Account space / Пространство аккаунта | `HTTP` |
| `material-projects` | 7 | [`areas/material-projects.md`](./areas/material-projects.md) | Material project / Проект учебных материалов | `HTTP` |
| `object-access` | 4 | [`areas/object-access.md`](./areas/object-access.md) | Object access / Доступ к объекту | `HTTP` |
| `longreads` | 10 | [`api/longreads.md`](./api/longreads.md) | Longread / Лонгрид | `lms_longread_events_total` |
| `manager` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Manager / Руководитель | `HTTP` |
| `manager-team-scope` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Team scope / Команда руководителя | `lms_org_scope_resolution_duration_seconds` |
| `memberships` | 1 | [`areas/users-accounts.md`](./areas/users-accounts.md) | Membership / Членство в организации | `HTTP` |
| `notifications` | 11 | [`areas/notifications-delivery.md`](./areas/notifications-delivery.md) | Notification / Уведомление | `lms_notification_deliveries_total` |
| `org-external-references` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | External reference / Внешний код оргструктуры | `HTTP` |
| `org-structure-admin` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Structure import / Импорт оргструктуры | `lms_org_import_rows_total` |
| `organization-access-scope` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Access scope / Область доступа | `lms_org_scope_resolution_duration_seconds` |
| `organizations` | 1 | [`areas/users-accounts.md`](./areas/users-accounts.md) | Organization | `HTTP` |
| `outbox` | 11 | [`areas/notifications-delivery.md`](./areas/notifications-delivery.md) | Outbox | `lms_outbox_pending_events` |
| `job-monitor` | 11 | [`areas/notifications-delivery.md`](./areas/notifications-delivery.md) | Background job / Фоновая задача | `HTTP` |
| `position-courses` | 5 | [`areas/courses-lessons.md`](./areas/courses-lessons.md) | Position courses / Курсы должности | `HTTP` |
| `positions` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Position / Должность | `HTTP` |
| `progress` | 6 | [`areas/learning-progress.md`](./areas/learning-progress.md) | Progress / Прохождение, Attempt / Попытка | `HTTP` |
| `reporting-lines` | 3 | [`areas/org-structure.md`](./areas/org-structure.md) | Reporting line / Линия подчинения | `HTTP` |
| `reports` | нет: отчёты считаются из моделей других областей, своих таблиц нет | [`areas/reports-analytics.md`](./areas/reports-analytics.md) | Report / Отчёт | `lms_report_build_duration_seconds` |
| `upload` | 7 | [`STORAGE_UPLOAD_STATUS.md`](./STORAGE_UPLOAD_STATUS.md) | Upload / Загрузка файла | `lms_s3_operation_duration_seconds` |
| `undo` | 12 | [`areas/undo.md`](./areas/undo.md) | Undo / Отмена удаления | `HTTP` |
| `user-fields` | 1 | [`areas/users-accounts.md`](./areas/users-accounts.md) | User field / Поле профиля | `HTTP` |
| `users` | 1 | [`areas/users-accounts.md`](./areas/users-accounts.md) | User / Пользователь | `HTTP` |

## Исключения

Модули без паспорта. Список явный, у каждой строки причина.

| Модуль | Причина |
| --- | --- |
| `health` | Технические маршруты `GET /health`, `/health/live`, `/health/ready` для оркестратора: своих данных, терминов и контракта нет; готовность проверяется самим оркестратором. |
| `openapi` | Отдаёт описание API из кода: сам является источником схем, у него нет моделей, терминов и своей метрики. |
