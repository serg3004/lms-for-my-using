# Контракт области: курсы, уроки, материалы

> **Статус:** `CURRENT`. Короткий контракт: состояния, правила, ошибки, права. Маршруты, схемы запросов и ответов: рантайм OpenAPI и контроллеры; поля: `apps/api/prisma/schema.prisma`. Карта моделей: [`DOMAIN_MODEL_MAP.md`](../DOMAIN_MODEL_MAP.md), раздел 5 и 7.

**Модули:** `courses`, `lessons`, `course-materials`, `course-access`, `position-courses`.
**Контроллеры:** `courses/courses.controller.ts`, `lessons/lessons.controller.ts`, `course-materials/course-materials.controller.ts`, `course-materials/material-malware-scan.controller.ts`, `position-courses/position-courses.controller.ts`.

## Состояния

| Сущность | Состояния | Как меняются |
| --- | --- | --- |
| Курс (`CourseStatus`) | `draft`, `published`, `archived` | `PATCH /courses/:id/status`; порядка переходов нет, любой в любой; запись в аудит `course.updated` |
| Урок (`LessonStatus`) | `draft`, `published`, `archived` | `PATCH /lessons/:id/status`; урок-лонгрид получает `published` только после публикации самого лонгрида |
| Материал (`CourseMaterialStatus`) | `active`, `archived` | `PATCH /materials/:id/status` |
| Проверка файла на вирусы (`MalwareScanStatus`) | `pending`, `scanning`, `available`, `rejected` | результат присылает сканер на внутренний маршрут `POST /internal/material-scans/:id/result` по общему секрету |
| Загрузка по частям (`MultipartUploadStatus`) | `pending`, `completed`, `aborted` | `POST …/file/multipart`, затем `…/complete` или `DELETE …/:uploadId` |
| Требование «должность — курс» (`PositionCourse.status`) | активно, `archived` | `POST /position-courses/:id/archive` и `…/restore` |

## Правила

- Всё принадлежит организации: чужая организация видит «не найдено», а не «запрещено».
- Курс и урок удаляются мягко (`deletedAt`); при удалении курса его `slug` освобождается, чтобы имя можно было занять снова.
- Слушатель без права на всю организацию в списке курсов не видит черновики (опубликованные и архивные видит); инструктор видит только курсы, где он назначен инструктором (одно правило на все ресурсы курса: [`INSTRUCTOR_COURSE_OWNERSHIP.md`](../INSTRUCTOR_COURSE_OWNERSHIP.md), код `course-access/course-access.policy.ts`); администратор видит всё.
- Предпосылки курса (этап 27.6): `GET/PUT /courses/:id/prerequisites` (чтение `course.read`, запись `course.edit`; петля и самоссылка отклоняются), `GET /courses/:id/lock` показывает, открыт ли курс текущему пользователю и каких курсов не хватает. Учащийся не записывает прогресс закрытого курса (`403 course_locked`) и урок вне порядка при `strictOrder` (`403 lesson_locked`). Срок сертификата `certValidMonths`; `POST /certificates/expiry-sweep` (администратор и менеджер) переводит просроченные сертификаты в `expired` и назначает пересдачу (`Assignment.source = recert`); то же делает фоновая задача каждые 6 часов.
- Порядок уроков задаётся целиком: в списке должен быть каждый активный урок курса ровно один раз.
- Тип урока-лонгрида менять нельзя; лонгрид создаётся вместе с уроком и только черновиком, публикуется своим действием (см. [`api/longreads.md`](../api/longreads.md)). Создать лонгрид можно, только если он включён для организации.
- Материал-файл проходит проверку на вирусы; скачать можно только файл со статусом `available`. Материал библиотеки без курса подключается к курсам связью (`/courses/:id/materials/connect`), у такого материала нет урока.
- Требование «должность — курс» одно на пару, обязательное или необязательное, с необязательным сроком в днях; дубликат отвергается.

## Ошибки

| Код | Когда |
| --- | --- |
| 400 | порядок уроков неполон или с повторами; смена типа лонгрида; лонгрид создан не черновиком или опубликован мимо своего действия; части загрузки неполны или не по порядку; размер объекта не совпал с заявленным; загрузка уже не активна |
| 401 | на внутренний маршрут сканера пришёл неверный секрет |
| 403 | действие не разрешено роли; материал библиотеки без курса создаёт только администратор; инструктор подключает к курсу только материал библиотеки, но не материал чужого курса |
| 404 | курс, урок, материал, должность или инструктор не найдены или чужие (в том числе курс вне назначений инструктора) |
| 409 | `slug` курса занят в организации, `slug` урока занят в курсе, материал уже подключён к курсу, требование должности уже есть, архивировать уже архивное |
| 503 | сканер вирусов не настроен или проверку не удалось поставить в очередь |

## Права

| Политика | Роли |
| --- | --- |
| `coursesRead` | admin, manager, instructor, learner |
| `coursesCreate` (создание, правка, статус, удаление, инструкторы) | admin, instructor |
| `lessonsRead` | admin, manager, instructor, learner |
| `lessonsReadAll` (список всех уроков организации) | admin |
| `lessonsCreate` | admin, instructor |
| `courseMaterialsRead` | admin, manager, instructor, learner |
| `courseMaterialsCreate` | admin, instructor |
| `positionCoursesRead`, `positionCoursesWrite` | admin |

Инструктор дополнительно ограничен своими курсами. Полная таблица: [`API_RBAC_MATRIX.md`](../API_RBAC_MATRIX.md) и [`generated/RBAC.md`](../../generated/RBAC.md).

## Связанное

- Хранение файлов и загрузка: [`STORAGE_UPLOAD_STATUS.md`](../STORAGE_UPLOAD_STATUS.md).
- Назначения и цели обучения: [`assignments-targets.md`](./assignments-targets.md).
