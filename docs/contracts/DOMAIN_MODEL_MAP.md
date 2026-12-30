# Карта доменной модели

> **Статус:** current. Это человеческая карта: какие модели к какой области относятся, как они связаны и как живут (удаление, архив, приватность, миграции).
> Поля, типы и индексы здесь **не** описываются: их единственный владелец `apps/api/prisma/schema.prisma` (решение DOC-12, ручные списки полей разъезжались с кодом). Автоматический перечень имён: [`generated/ENTITIES.md`](../generated/ENTITIES.md).

## Как поддерживать карту

- Каждая модель Prisma обязана быть названа в этом файле в обратных кавычках ровно в одной области. Это проверяет `scripts/domain-model-map.test.mjs`: новая модель без записи роняет CI.
- Жизненный цикл и связи описываются словами. Если меняется смысл (удаление стало мягким, появился новый владелец, изменилась приватность), правится эта карта и при необходимости ADR из [`architecture/adr/`](../architecture/adr/).
- Права и роли: [`API_RBAC_MATRIX.md`](./API_RBAC_MATRIX.md). Откат и порядок миграций: [`MIGRATION_BACKUP_POLICY.md`](../runbooks/MIGRATION_BACKUP_POLICY.md). Термины: [`GLOSSARY.md`](./GLOSSARY.md).

Общие правила для всех областей:

- Почти всё принадлежит организации (`organizationId`), чужая организация данные не видит; удаление организации каскадно удаляет её данные.
- «Мягкое» удаление (`deletedAt`) и архив (`archivedAt`) скрывают запись из списков, но не стирают историю; настоящее удаление строки делают только отдельные процедуры (хранение, очистка, каскад организации).
- Миграции только вперёд; любая миграция, которая переносит данные, повторяема (можно запустить дважды) и описана в `MIGRATION_BACKUP_POLICY.md` с пунктом «проверить на копии боевой базы».

## 1. Организация и люди

Модели: `Organization`, `OrganizationTheme`, `User`, `Membership`, `UserInvitation`, `UserFieldDefinition`, `UserFieldValue`, `UserBadge`, `ExternalInspector`, `BadgeScanLog`, `Account`, `AccountIdentity`.

Контракт области: [`areas/users-accounts.md`](./areas/users-accounts.md).

- Организация это граница арендатора; тема оформления одна на организацию. Пользователь принадлежит организации через членство.
- Приглашение хранится хэшем, имеет срок, отметки «использовано» и «отозвано» и счётчик отправок. Пользовательские поля задаются организацией (определение) и хранятся значением на человека.
- Бейдж и внешний проверяющий нужны проверке по QR; журнал сканирований только дополняется.
- Риски миграций: переименование роли или поля затрагивает входы, приглашения и отчёты одновременно.

## 2. Вход, сессии и связь с мессенджерами

Модели: `PasswordResetToken`, `PasswordHistory`, `Session`, `QrLoginRequest`, `LoginAttempt`, `LoginEvent`, `UserTwoFactor`, `UserTelegramLink`, `TelegramLinkCode`.

Контракт области: [`AUTH_SESSION_STORE_DESIGN.md`](./AUTH_SESSION_STORE_DESIGN.md), [`AUTH_TOKEN_REVOCATION.md`](./AUTH_TOKEN_REVOCATION.md), [`areas/users-accounts.md`](./areas/users-accounts.md) (Telegram и приглашения).

- Токены и коды хранятся хэшем и живут недолго; сессии можно отозвать все сразу ([`AUTH_TOKEN_REVOCATION.md`](./AUTH_TOKEN_REVOCATION.md)).
- Попытки и события входа только дополняются и нужны для блокировок и расследований.
- Связь с Telegram создаётся одноразовым кодом; отвязка удаляет связь, история доставки остаётся.

## 3. Оргструктура

Модели: `Group`, `GroupMember`, `ManagerGroup`, `DepartmentType`, `Department`, `DepartmentMembership`, `DepartmentManager`, `DepartmentTeamMember`, `OrgSyncSettings`, `Position`, `PositionCourse`, `Competency`, `CompetencyCourse`, `PositionCompetency`, `OrgStructureSnapshot`, `ReportingLine`, `OrgStructureEvent`, `OrgStructureImportPreview`, `OrgExternalReference`.

Контракт области: [`areas/org-structure.md`](./areas/org-structure.md).

- Подразделение это дерево; сотрудник состоит в подразделениях, у руководителя есть зона ответственности (подразделения и группы).
- Этап 27.8: `Group.isDynamic` и `Group.rule` (подразделение с вложенными, должность, роль, принят за N дней) делают группу динамической, состав пересчитывается при сохранении и по кнопке; `OrgStructureSnapshot` хранит имя и дерево подразделений (не больше 30 на организацию) для сравнения с текущей структурой; `Competency` (уникальное имя в организации) связана с курсами через `CompetencyCourse`, требуемый уровень 1–3 для должности хранит `PositionCompetency` (нет строки — не требуется), уровень сотрудника считается по завершённым назначениям курсов компетенции.
- Должность связана с курсами через `PositionCourse`: это матрица требований (требование, срок в днях, архив); одна запись на (организация, должность, курс).
- Импорт работает в два шага: предпросмотр (хранится хэшем, с отметкой применения и сроком), потом применение; каждое изменение пишет событие структуры. Внешние идентификаторы связывают записи с чужими системами.
- Область видимости руководителя вычисляется из этих связей, а не хранится отдельно (см. модуль `manager-team-scope`).

## 4. Роли и доступ

Модели: `CustomRole`, `CustomRolePermission`, `UserCustomRoleAssignment`, `RoleRightOverride`, `ObjectAccess`, `ObjectAccessMember`, `ObjectComment`, `ObjectCover`.

Контракт области: [`areas/access-audit.md`](./areas/access-audit.md), [`areas/object-access.md`](./areas/object-access.md).

- Базовые роли заданы кодом, собственные роли организации добавляются поверх; права роли это набор разрешений, а не отдельные флаги пользователя. `RoleRightOverride` хранит только галочки таблицы «Роли и права», отличающиеся от значений по умолчанию (роль, право, включено). Порядок выкладки: [`CUSTOM_ROLES_ROLLOUT.md`](../runbooks/CUSTOM_ROLES_ROLLOUT.md).

## 5. Курсы и уроки

Модели: `Course`, `CourseInstructor`, `CoursePrerequisite`, `Lesson`, `CourseRating`, `LessonQuestion`.

Контракт области: [`areas/courses-lessons.md`](./areas/courses-lessons.md).

- Курс принадлежит организации, у него есть инструкторы ([`INSTRUCTOR_COURSE_OWNERSHIP.md`](./INSTRUCTOR_COURSE_OWNERSHIP.md)); урок принадлежит курсу, порядок и адрес уникальны внутри курса.
- Обложка курса: `Course.color` (цвет из палитры папок) и `Course.coverIcon` (значок из короткого списка), оба необязательные; своя картинка хранится ключом `Course.coverObjectKey` с типом `coverMimeType` и временем `coverUpdatedAt` (этап 28.4). Модуль курса: `Lesson.sectionTitle`, уроки с одинаковым названием образуют один модуль, пусто означает «без модуля»; отдельной сущности «модуль» нет.
- Предпосылки: `CoursePrerequisite` (курс, требуемый курс; без петель и самоссылок), `Course.strictOrder` (уроки строго по порядку), `Course.certValidMonths` (срок действия сертификата, 1–120 месяцев, пусто означает бессрочный). Закрытый курс не даёт прогресса учащемуся (`course_locked`, `lesson_locked`).
- Этап 28.10: оценка курса (`CourseRating`, одна на человека и курс, балл и необязательный отзыв) и вопрос ученика по уроку (`LessonQuestion`, с ответом, его автором и временем). Оба принадлежат организации и удаляются вместе с курсом или уроком.
- Удаление курса и урока мягкое. Урок остаётся «якорем» подключённых материалов (лонгрид, тест); удалять урок, пока на нём держится чужой прогресс, нужно осознанно.

## 6. Назначения, прогресс и сертификаты

Сертификат относится либо к курсу, либо к лонгриду, прочитанному самостоятельно (этап 28.11): ровно одно из полей `courseId` и `longreadId` заполнено.

Модели: `Assignment`, `Progress`, `Certificate`, `WorkSubmission`, `AssignmentRule`, `AssignmentRuleCourse`, `AssignmentRuleGrant`, `AssignmentRuleRun`.

- Этап 27.9: правило автоназначения (`AssignmentRule`: когда сработать, подразделение с вложенными, должность, роль, срок, «снимать при переводе») со своими курсами (`AssignmentRuleCourse`); `AssignmentRuleGrant` хранит «правило дало человеку этот курс» и не даёт назначить повторно; `AssignmentRuleRun` — журнал запусков. Созданное правилом назначение — обычное `Assignment` с `source = 'rule'`.
- Этап 28.5: `WorkSubmission` — практическая работа ученика по уроку (файл и/или текст) со статусом `new`, `accepted` или `returned`, баллом и комментарием проверяющего; `Assignment.progressPercent` — доля курса, записанная вручную.

- Срок сертификата: `Certificate.validUntil`, `Certificate.expiryNoticeAt` (когда ушло напоминание «срок заканчивается через 30 дней», один раз; при продлении сбрасывается), статус `expired`; просроченный сертификат продлевается на месте после нового прохождения. `Assignment.source` (`manual`, `rule`, `recert`): назначение на пересдачу создаётся фоновой проверкой сроков.

Контракт области: [`areas/assignments-targets.md`](./areas/assignments-targets.md), [`areas/learning-progress.md`](./areas/learning-progress.md).

- Назначение связывает человека (группу, подразделение) с курсом; прогресс один на (курс, урок, человек) и хранит позицию чтения лонгрида.
- Сертификат выдаётся за курс, а не за отдельный материал; на (организация, курс, человек) он один (уникальный ключ), состояние `issued`, `expired` или `revoked` (отозванный остаётся в списке, этап 28.3).
- Сброс прогресса не должен удалять личные данные читателя (см. раздел 10).

## 7. Материалы и файлы

Модели: `CourseMaterial`, `CourseMaterialLink`, `MultipartUpload`, `MaterialFileDeletionAudit`, `LibraryFolder`, `MaterialProject`, `MaterialProjectMember`, `MaterialProjectItem`, `MaterialProjectFavorite`.

Контракт области: [`areas/courses-lessons.md`](./areas/courses-lessons.md), [`areas/library-folders.md`](./areas/library-folders.md), [`areas/material-projects.md`](./areas/material-projects.md), [`STORAGE_UPLOAD_STATUS.md`](./STORAGE_UPLOAD_STATUS.md).

- Файл это запись материала плюс объект в хранилище ([`STORAGE_UPLOAD_STATUS.md`](./STORAGE_UPLOAD_STATUS.md)); составная загрузка живёт до завершения или истечения.
- Папки библиотеки общие для разных видов материалов (тип папки различает назначение): курсы, назначения, материалы, лонгриды и задания (`scope = lesson`, у урока есть `folderId` и `durationMinutes`, этап 28.3). Запись-папка проекта хранит цвет (`MaterialProjectItem.color`), запись проекта может ссылаться на материал библиотеки (`refType = material`).
- Удаление файла оставляет запись аудита: кто, когда, почему.
- Проект «Учебных материалов» (этап 27.14): `MaterialProject` с участниками и ролью (`owner`, `editor`, `assigner`, `viewer`), записи `MaterialProjectItem` (папка, курс, траектория, лонгрид, чек-лист, тест, задание, ссылка; ссылка на объект библиотеки через `refType`+`refId` без внешнего ключа), `MaterialProjectFavorite` (избранное у каждого своё). Удаление записи и проекта мягкое (`deletedAt`).

## 8. Тесты

Модели: `Assessment`, `AssessmentFolder`, `AssessmentAssignment`, `AssessmentPlacement`, `AssessmentQuestion`, `AssessmentAnswerOption`, `QuestionBankFolder`, `QuestionBankEntry`, `AssessmentAttempt`, `AssessmentAttemptAnswer`, `AssessmentAnalyticsLayout`, `AssessmentEditorPresence`, `AssessmentFeedbackTemplate`, `AssessmentFeedbackResponse`, `AssessmentAttemptGrant`.

Контракт области: [`areas/assessments.md`](./areas/assessments.md).

- Тест самостоятелен (папки, назначение) и подключается в курс или лонгрид через размещение ([`ADR_PLACEMENTS_AND_ASSIGNMENT.md`](../architecture/adr/ADR_PLACEMENTS_AND_ASSIGNMENT.md)).
- Попытка хранит снимок ответов; правка вопросов не переписывает прошлые попытки. Банк вопросов отдельный, вопрос копируется в тест.
- Этап 28.10: `AssessmentAttemptGrant` — одна лишняя попытка, выданная одному человеку поверх предела теста (кто выдал и когда).
- Присутствие в редакторе временное; раскладка аналитики личная настройка.

## 9. Чек-листы

Модели: `Checklist`, `ChecklistFolder`, `ChecklistItemGroup`, `ChecklistItem`, `ChecklistTemplate`, `ChecklistScale`, `ChecklistScaleLevel`, `ChecklistAnswerSet`, `ChecklistInstance`, `ChecklistInstanceLocation`, `ChecklistInstanceEvent`, `ChecklistItemResult`, `ChecklistPhoto`, `ChecklistVoiceNote`, `ChecklistTask`, `ChecklistSchedule`, `Remediation`, `ChecklistLocationCapture`, `ChecklistWorkplaceSettings`, `Workplace`, `ChecklistSession`, `ChecklistSessionEvent`, `ChecklistScoreRevision`, `ChecklistSessionReminder`, `ChecklistIdempotencyKey`, `ChecklistAnalyticsFilterSet`, `ChecklistAnalyticsDashboardLayout`.

`Remediation` (этап 28.11): урок, выданный за ошибку в тесте или на проверке. Одна строка на ошибку и урок (`sourceId` — попытка или заполненный лист); `readAt` — урок прочитан, `recheckedAt` — повторная проверка открыта. Урок — опубликованный самостоятельный лонгрид, назначается строкой `LongreadAssignment` с источником `remedial`.

Контракт области: [`api/checklist-sessions.md`](./api/checklist-sessions.md) и соседние файлы `api/checklist-*.md`.

- Экземпляр и сессия работают по снимку шаблона на момент запуска ([`CHECKLIST_INSTANCE_SNAPSHOTS.md`](./CHECKLIST_INSTANCE_SNAPSHOTS.md), [`CHECKLIST_SESSION_WORKFLOW.md`](./CHECKLIST_SESSION_WORKFLOW.md)); события и пересчёты оценки только дополняются.
- Ключ идемпотентности защищает повторную отправку с телефона. Фото, голос и место это приложения к результату и подчиняются правилам проверки ([`CHECKLIST_PHOTO_REVIEW_CONTRACT.md`](./CHECKLIST_PHOTO_REVIEW_CONTRACT.md)).
- Рабочее место (этап 27.18): `Workplace` с названием, подразделением, объектом (чек-лист, курс, материал библиотеки или лонгрид) и необязательной точкой; в код входит только случайный `token`. Радиус карты проверок лежит в `ChecklistWorkplaceSettings.geoRadiusMeters`, а точки карты читаются из `ChecklistLocationCapture`.
- Место самостоятельной проверки (этап 28.7): `ChecklistInstanceLocation`, одна запись на проверку без сессии.

## 10. Лонгриды

Модели: `Longread`, `LongreadDocument`, `LongreadChapter`, `LongreadBlock`, `LongreadRevision`, `LongreadPlacement`, `LongreadAssignment`, `LongreadAssignmentRule`, `LongreadAssignmentRuleRun`, `LongreadLinkAccess`, `LongreadReading`, `LongreadProgressReset`, `LongreadReaderMark`, `LongreadExchangeCode`, `LongreadInteractionTotal`, `LongreadInteractionSession`, `LongreadChapterFeedback`, `LongreadReaction`, `LongreadTemplate`, `LongreadAnalyticsDashboard`, `LongreadBlockComment`, `LongreadSavedBlock`.

Комментарий к блоку (`LongreadBlockComment`, этап 28.11) виден только авторам черновика, читатели его не получают; удаляется вместе с лонгридом. Сохранённый блок (`LongreadSavedBlock`) принадлежит организации и хранит свои копии файлов, поэтому изменения и удаление исходного лонгрида его не затрагивают; удаляет автор или администратор.

Дашборды аналитики лонгридов (`LongreadAnalyticsDashboard`, этап 27.16): принадлежат одному человеку в организации, хранят порядок, размер и скрытие карточек (`cards` JSON); дашборд с пустым именем основной, создаётся при первом открытии, последний удалить нельзя.

Реакция читателя (`LongreadReaction`, этап 28.11): один эмодзи на человека под блоком «Реакция» в каждом месте чтения; удаляется вместе с лонгридом или учётной записью.

Контракт области: [`api/longreads.md`](./api/longreads.md).

- Лонгрид отдельная сущность ([`ADR_LONGREAD_SEPARATE_ENTITY.md`](../architecture/adr/ADR_LONGREAD_SEPARATE_ENTITY.md)); документ с главами, блоками и версиями хранит содержимое, размещение подключает лонгрид к уроку курса, назначение и ссылка дают самостоятельный доступ.
- Правила автоназначения и журнал их срабатываний: журнал срабатываний уникален по (правило, человек), поэтому повторный запуск правила никого не назначает дважды.
- Чтение и сброс чтения привязаны к месту (курс или самостоятельно); сброс чтения не затрагивает закладки.
- Закладки, цвета и заметки читателя **личные**: видны только владельцу, не входят в аналитику и отчёты руководителя, переживают сброс чтения ([`ADR_LONGREAD_READER_MARKS.md`](../architecture/adr/ADR_LONGREAD_READER_MARKS.md)).
- Дневные счётчики взаимодействий хранятся по лонгриду, месту, главе и блоку 365 дней. Последний блок хранится по случайному идентификатору вкладки до 30 дней. В телеметрии нет связи с аккаунтом или текста. Группы фиксируются при чтении для отчёта руководителя.
- Отзыв связан с читателем, главой и местом. Автор видит вопрос и отвечает в аналитике. Отзыв и связанные уведомления очищаются через 365 дней после последнего изменения.
- Шаблон лонгрида (`LongreadTemplate`) принадлежит организации, удаляется мягко (`deletedAt`) и хранит только структуру, настройки и оформление: без файлов, тестов, результатов, прогресса и языковых версий. Лонгрид, созданный из шаблона, получает копию с новыми идентификаторами и с шаблоном не связан. Встроенные шаблоны живут в коде, таблицы у них нет.
- Приглашённые редакторы связаны с лонгридом. Доступ требует действующего права редактирования в организации. Двухминутные пометки редактирования принадлежат черновику и перестают действовать по истечении срока. Сохранения черновика лонгрида записываются в аудит в той же транзакции.
- Удаление мягкое, но запрещено, пока лонгрид подключён в курс (ответ `longread_in_use`); удаление пишется в аудит ([`ADR_LONGREAD_DELETE_AND_REUSE.md`](../architecture/adr/ADR_LONGREAD_DELETE_AND_REUSE.md)).
- Архив лонгрида (`Longread.archivedAt`, PR 637) только прячет его из вкладок библиотеки, кроме вкладки «Архив»: места, версии и прогресс читателей остаются, доступ не меняется; возврат очищает поле. Миграция добавляет один необязательный столбец, обратима удалением столбца.
- Код обмена один на лонгрид, хранится хэшем и действует 24 часа; ссылка и QR самостоятельного чтения тоже хранятся хэшем, новая ссылка отзывает прежний доступ.
- Риски миграций: перенос из старой связи «урок и лонгрид» повторяемый; перед включением каждой миграции лонгридов проверка на копии боевой базы.

## 11. Уведомления и доставка

Модели: `Notification`, `OutboxEvent`, `MessageDelivery`, `NotificationPreference` (каналы человека), `EscalationRule`, `EscalationLog` (правила эскалации и их журнал).

Контракт области: [`areas/notifications-delivery.md`](./areas/notifications-delivery.md).

- Событие сначала записывается в `OutboxEvent` в той же транзакции, что и изменение, потом фоновая задача публикует его и ставит отметку, а старые опубликованные записи удаляются по сроку; поэтому уведомление не теряется и не уходит при откате.
- `MessageDelivery` журнал доставки: канал, вид сообщения, состояние и код ошибки; текстов писем и секретов в нём нет.
- Уведомление в приложении принадлежит получателю и помечается прочитанным.

## 12. Аудит и AI

Модели: `AuditLog`, `OrganizationAiSettings`, `AiRequestLog`, `UndoEntry`.

Контракт области: [`areas/access-audit.md`](./areas/access-audit.md), [`areas/ai-layer.md`](./areas/ai-layer.md), [`areas/undo.md`](./areas/undo.md).

- Аудит только дополняется: кто, что, когда, над чем; ключи и пароли в записи не попадают.
- AI выключен по умолчанию и включается организацией с согласием, лимитами и перечнем функций; журнал запросов хранит только объёмы и исход, не тексты ([`ADR_AI_LAYER_OFF_BY_DEFAULT.md`](../architecture/adr/ADR_AI_LAYER_OFF_BY_DEFAULT.md)).

## 13. Отчёты, сохранённые виды и расписание

Модели: `SavedReport`, `ReportSchedule`, `ReportRun`, `BiAccessToken`, `AnalyticsBoards`.

Контракт области: [`api/reports.md`](./api/reports.md).

- Всё принадлежит организации; сохранённый вид и расписание видит и меняет только их владелец-администратор. Отчёт конструктора (`SavedReport` вида `builder`) и раскладки дашбордов (`AnalyticsBoards`, одна строка на человека) принадлежат своему автору.
- `ReportSchedule.mailToId` — сотрудник организации, которому файл уходит письмом (если настроена почта).
- Настройки отчёта (период, срез, фильтры, колонки) хранятся как JSON `config`; файл не хранится, а делается заново по этим настройкам.
- `ReportRun` — история сделанных файлов (вручную и по расписанию): название, число строк, кто и когда; значений из отчёта в ней нет.
- Расписание ведёт владелец: если он перестал быть администратором, расписание выключается, а не работает с чужими правами.
- `BiAccessToken` (этап 27.13): ключ только для чтения для BI-инструментов; хранится только SHA-256 ключа и последние 4 символа, у организации действует один ключ, новый отключает старый.
