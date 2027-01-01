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
- Картинка-обложка курса (этап 28.4): `POST /courses/:id/cover` (файл JPEG, PNG, GIF или WebP до 8 МБ; право `coursesCreate` и право редактировать именно этот курс), `DELETE /courses/:id/cover`, чтение `GET /courses/:id/cover/file` (право `coursesRead`, с `ETag`). Выбор значка или цвета обложки картинку не стирает, а «Удалить картинку» её снимает; каждое изменение пишется в аудит `course.updated` с полем `cover`. Курс отдаёт `coverUpdatedAt`, по нему клиент знает, что картинка есть.
- Задания (этап 28.3, экран `/admin/lessons`): урок имеет `durationMinutes` (1-600 минут, необязательно) и `folderId` (папка раздела `lesson` общего механизма папок, см. [`library-folders.md`](./library-folders.md)). `GET /lessons?page&pageSize&q&courseId&status&type&folderId` (`folderId=root` - верхний уровень) отвечает `{ items, page, pageSize, total, typeCounts }`, где `typeCounts` - число заданий каждого типа и `all` при тех же поисковых условиях, кроме типа. `GET /lessons/board` с теми же условиями отдаёт доску по статусам: `{ columns: [{ status, total, items }] }` (в колонке до 12 свежих заданий и настоящее число `total`). Оба маршрута требуют `lesson.read.all` или `lesson.board.read` (администратор, менеджер, инструктор, наставник; инструктор видит только задания своих курсов); урок-лонгрид скрыт, пока лонгриды выключены для организации.
- Плитки и таблица курсов (этап 28.3): `GET /courses?stats=1` добавляет к каждому курсу `stats: { assigned, completionPercent }` - сколько человек получили курс (кроме отменённых назначений) и какая доля из них его завершила.
- Библиотека материалов (этап 28.3): каждая строка `GET /material-library` несёт `type` (`pdf`, `doc`, `xls`, `ppt`, `img`, `video`, `zip`, `link`; тип берётся по окончанию имени файла, ссылка - отдельный тип); `GET /material-library/summary` (`material.edit` или `material.library.read`) отвечает `{ total, archived, types }` - число материалов каждого типа для чипов экрана, архивные считаются только в `archived`.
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
| `coursesRead` | admin, manager, instructor, mentor, learner |
| `coursesCreate` (создание, правка, статус, удаление, инструкторы) | admin, instructor |
| `lessonsRead` | admin, manager, instructor, mentor, learner |
| `lessonsBoardRead` (список и доска «Задания») | admin, manager, instructor, mentor |
| `lessonsReadAll` (список всех уроков организации) | admin |
| `lessonsCreate` | admin, instructor |
| `courseMaterialsRead` | admin, manager, instructor, mentor, learner |
| `materialLibraryRead`, `materialProjectsRead` (смотреть библиотеку и учебные материалы) | admin, manager, instructor, mentor |
| `courseMaterialsCreate` | admin, instructor |
| `positionCoursesRead`, `positionCoursesWrite` | admin |

Инструктор дополнительно ограничен своими курсами. Полная таблица: [`API_RBAC_MATRIX.md`](../API_RBAC_MATRIX.md) и [`generated/RBAC.md`](../../generated/RBAC.md).

## Чтение учеником

Ученик (и сотрудник в портале пользователя) не открывает и по прямому адресу: черновики курса и урока, курс «Только выбранным» без него, файлы только таких мест и файлы закрытой папки, нигде не прикреплённые. Ответ на любой отказ один: `404`, `details[0].code = content_unavailable`. Таблица: [`ADR_CONTENT_ACCESS.md`](../../architecture/adr/ADR_CONTENT_ACCESS.md).

## Связанное

- Хранение файлов и загрузка: [`STORAGE_UPLOAD_STATUS.md`](../STORAGE_UPLOAD_STATUS.md).
- Назначения и цели обучения: [`assignments-targets.md`](./assignments-targets.md).
