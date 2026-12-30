# Glossary

Этот glossary намеренно короткий: он устраняет только повторяющиеся терминологические конфликты. Он не является inventory ролей, permissions или data model (для неё см. [`DOMAIN_MODEL_MAP.md`](./DOMAIN_MODEL_MAP.md)). Current implementation facts по-прежнему проверяются по canonical owner-sources из [`docs/README.md`](../README.md).

| Термин | Current meaning | Что не следует подразумевать |
|---|---|---|
| **Mentor / Наставник / `mentor`** | Текущее техническое имя отдельной роли. Набор ролей принадлежит Prisma/shared role constants, permissions — `rolePolicies`/guards. Контекст решения: [`ADR_CURATOR_ROLE.md`](../architecture/adr/ADR_CURATOR_ROLE.md). | Не считать синонимом `instructor` и не выводить permissions из слова «наставник». |
| **Curator / Куратор** | Legacy/ambiguous product wording, сохранённое в historical context и ADR. В current technical role set имя `curator` не является canonical role name. | Не создавать enum/permission `curator` по старому тексту и не заменять им `mentor` или `instructor` без нового решения. |
| **Instructor / Инструктор / `instructor`** | Текущее техническое имя instructor-role. Workspace/course semantics описываются current contracts, например [`INSTRUCTOR_WORKSPACE.md`](./INSTRUCTOR_WORKSPACE.md), а permissions принадлежат code owner-sources. | Не использовать как общий перевод для любого reviewer/mentor. |
| **Learner / Ученик / Student / `learner`** | `learner` — canonical technical role name в schema/API/code. «Ученик»/student допустимы как human-facing product wording, если контекст не требует literal enum value. | Не вводить отдельную technical role `student` только из UI/продуктового текста. |
| **Undo / Отмена удаления / «Отменить»** | Возврат только что удалённого тем же человеком в течение десяти минут; запись `UndoEntry`, правила в модуле `undo`. | Не считать корзиной: после срока вернуть нельзя. |
| **Organization** | Persisted tenant/domain boundary, связанная с `organizationId`, memberships и organization-scoped data. Canonical data model — [`schema.prisma`](../../apps/api/prisma/schema.prisma). | Не путать с role-specific UI area или navigation shell. |
| **Workspace** | Role-oriented frontend area/navigation context, например instructor workspace. Это UX/navigation concept, а не отдельная persisted organization. | Не использовать `workspace` как синоним tenant/organization или как новый data-model entity без отдельного решения. |

## Обучающие материалы и учёт

| Термин | Current meaning | Что не следует подразумевать |
|---|---|---|
| **Course / Курс, Lesson / Урок** | Курс это набор уроков организации; урок принадлежит курсу и служит «якорем», к которому подключаются материалы (лонгрид, тест). | Урок не равен лонгриду: лонгрид это отдельная сущность ([`ADR_LONGREAD_SEPARATE_ENTITY.md`](../architecture/adr/ADR_LONGREAD_SEPARATE_ENTITY.md)). |
| **Longread / Лонгрид** | Самостоятельный материал с главами и блоками, версиями (черновик и опубликованная), папками, назначением и ссылкой. | Не страница курса и не «статья» базы знаний. |
| **Last block / Последний блок чтения** | Последний видимый или использованный блок незавершённого сеанса после 30 минут без активности. | В отчёте используются сеансы за последние 30 дней. |
| **Chapter / Глава, Block / Блок** | Глава делит лонгрид на части; блок это единица содержимого (текст, картинка, галерея, «до и после», числа, шаги, упражнение). | Блок не является отдельным файлом. Визуальные блоки лежат только на верхнем уровне главы. |
| **Placement / Размещение** | Подключение самостоятельного материала (лонгрид, тест) в урок курса с порядком и признаком обязательности ([`ADR_PLACEMENTS_AND_ASSIGNMENT.md`](../architecture/adr/ADR_PLACEMENTS_AND_ASSIGNMENT.md)). | Не копия материала и не назначение. |
| **Assignment / Назначение** | Кому и что нужно пройти: курс, тест или лонгрид человеку, группе, подразделению. | Не размещение и не прогресс. |
| **Work submission / Практическая работа** | Файл и/или текст, присланные учеником по практическому уроку; проверяющий засчитывает или возвращает. | Не попытка теста и не чек-лист. |
| **Progress / Прохождение, Attempt / Попытка** | Прогресс считается по месту (курс или самостоятельно); попытка это одно прохождение теста со снимком ответов. | Отключение материала от курса прогресс не стирает. |
| **Reader mark / Закладка, заметка читателя** | Личная закладка, цвет и заметка читателя лонгрида; видны только владельцу и переживают сброс чтения ([`ADR_LONGREAD_READER_MARKS.md`](../architecture/adr/ADR_LONGREAD_READER_MARKS.md)). | Не комментарий для автора и не часть аналитики. |
| **Longread editor lease / Пометка редактирования лонгрида** | Временная пометка с именем автора у главы или блока. Продлевается при работе в редакторе и снимается при выходе или по истечении двух минут. | Для разрешения конфликта черновика сервер сравнивает ревизии. |
| **Longread template / Шаблон лонгрида** | Готовая структура лонгрида (главы, порядок блоков, настройки, оформление) для нового лонгрида; встроенные шаблоны есть в коде, свои шаблоны организация сохраняет из лонгрида. Файлы, тесты, результаты и личные данные в шаблон не попадают. | Не шаблон блока и не копия лонгрида: созданный лонгрид с шаблоном не связан. |
| **Exchange code / Код обмена** | Временный код (24 часа), по которому лонгрид копируют из одной организации в другую. | Не ссылка для чтения. |
| **Checklist instance / session** | Экземпляр это запуск чек-листа по снимку шаблона; сессия это проверка конкретного человека с событиями и оценкой. | Правка шаблона не меняет начатые экземпляры. |
| **Outbox** | Таблица событий, записываемых вместе с изменением и публикуемых фоновой задачей; основа уведомлений. | Не журнал доставки (это `MessageDelivery`). |

## Термины модулей API

Каждый модуль `apps/api/src/modules/*` назван здесь одним термином (или термином из таблиц выше): так модули сопоставляются с [`MODULE_PASSPORT.md`](./MODULE_PASSPORT.md).

| Термин | Current meaning | Что не следует подразумевать |
|---|---|---|
| **User / Пользователь** | Человек с учётной записью внутри организации; роль ему выдаёт отдельная запись членства. | Не роль и не сотрудник в оргструктуре: подразделения и должности описаны отдельно. |
| **Membership / Членство в организации** | Запись «пользователь имеет роль в организации»; одна роль одной записью. | Не членство в подразделении и не в группе. |
| **User field / Поле профиля** | Поле, которое организация добавляет к карточке человека (определение) и значение этого поля у человека. | Не колонка таблицы пользователей: набор полей задаёт организация. |
| **Employee card / Карточка сотрудника** | Сводка о человеке по QR-бейджу для проверяющего, включая внешнего проверяющего с доступом до даты. | Не профиль в личном кабинете. |
| **Session / Сессия входа** | Пара access/refresh токенов в cookie с хранилищем сессий, блокировкой после неудачных попыток и отзывом. | Не сессия проверки по чек-листу. |
| **Department / Подразделение** | Узел дерева организации: тип, родитель, архив; в нём состоят люди и назначаются руководители. | Не группа обучения. |
| **Department membership / Членство в подразделении** | Период, в течение которого человек состоит в подразделении (основное или дополнительное). | Не членство в организации. |
| **Department manager / Руководитель подразделения** | Закреплённый за подразделением руководитель: прямой или функциональный, режим `LOCAL`, `INHERIT`, `MERGE`. | Не роль `manager`: роль даёт права, а руководитель подразделения определяет зону. |
| **Manager / Руководитель** | Пользователь с ролью `manager` и его рабочий раздел: команда, прогресс и назначения по своей зоне. | Не любой, кто руководит в оргструктуре без роли. |
| **Team scope / Команда руководителя** | Набор людей, которых руководитель видит по оргструктуре и линиям подчинения. | Не список группы. |
| **Access scope / Область доступа** | Условие выборки, которое ограничивает данные ролью и зоной человека в запросах других модулей. | Не право: право решает «можно ли», область «над кем». |
| **Reporting line / Линия подчинения** | Период подчинения одного человека другому (прямая, функциональная, проектная). | Не руководитель подразделения. |
| **Position / Должность** | Справочник должностей организации; к должности можно привязать курсы. | Не роль доступа. |
| **Assignment rule / Правило автоназначения** | Правило «условие → курсы → срок»: назначает курсы новому сотруднику или при переводе, один раз на человека и курс. | Не путать с `LongreadAssignmentRule` (только лонгриды) и с курсами должности (они не создают назначение). |
| **Position courses / Курсы должности** | Курсы, назначаемые всем, кто занимает должность. | Не отдельное назначение: итог считает резолвер целей. |
| **Group / Группа** | Произвольный список людей организации для назначений и отчётов. | Не подразделение. |
| **External reference / Внешний код оргструктуры** | Идентификатор подразделения или должности во внешней системе. | Не идентификатор в этой базе. |
| **Structure import / Импорт оргструктуры** | Загрузка CSV: предпросмотр, затем применение по одноразовому токену. | Не импорт пользователей из внешней системы по расписанию. |
| **Learning target / Адресат назначения** | Итог расчёта: кому и из каких источников (прямо, подразделение, группа, должность, самозапись) нужно пройти курс. | Не запись назначения: она хранит только цель. |
| **Course material / Материал курса** | Материал библиотеки, подключённый к курсу или уроку. | Не лонгрид-урок: у него свой модуль. |
| **Course prerequisite / Предпосылка курса** | Курс, который нужно пройти до другого курса; пока он не пройден, учащемуся курс закрыт. | Не рекомендация: сервер не пускает к урокам закрытого курса. |
| **Course access / Доступ к курсу** | Политика, кто видит и проходит курс: организация, назначение, самозапись. | Не роль. |
| **Library folder / Папка библиотеки** | Папка одного из четырёх разделов (курсы, назначения, материалы, лонгриды) с правилами доступа. | Не файловое хранилище. |
| **Workplace / Рабочее место** | Место в организации со своим QR-кодом: код открывает чек-лист, курс или лонгрид; у места может быть точка на карте. | Не подразделение и не сессия чек-листа. |
| **Account space / Пространство аккаунта** | Организация аккаунта со своим цветом: пустая при создании, со своими людьми и настройками; «удалить» значит архивировать. | Не подразделение. |
| **Account owner / Владелец аккаунта** | Человек, который создаёт пространства и переключается между ними; в каждом пространстве у него своя строка администратора. | Не администратор одной организации. |
| **Material project / Проект учебных материалов** | Своё пространство в разделе «Учебные материалы»: пустое при создании, с участниками и ролями, папками и записями (в том числе ссылками на курсы, тесты, чек-листы и лонгриды библиотеки). | Не курс и не папка библиотеки. |
| **Assessment / Тест** | Набор вопросов с правилами прохождения и попытками. | Не чек-лист и не вопрос в лонгриде. |
| **Certificate / Сертификат** | Документ о завершении курса или сдаче теста; PDF строится по запросу. | Не бейдж с QR. |
| **Learner dashboard / Кабинет ученика** | Сводка «что мне делать»: продолжить, ближайшие сроки, сертификаты, только свои данные. | Не отчёт руководителя. |
| **Notification / Уведомление** | Запись для человека внутри приложения; доставка в почту или Telegram идёт отдельно. | Не отправленное сообщение: его исход хранит доставка. |
| **Background job / Фоновая задача** | Работа в очереди (напоминания, письма, пересчёты), которую выполняет воркер. | Не запрос пользователя. |
| **Object access / Доступ к объекту** | Список людей у одного курса, лонгрида, чек-листа, теста или подразделения: «Всем с правом на раздел» (по умолчанию) или «Только выбранным», у каждого уровень «может открыть» или «может изменять». Администратор видит всё. | Не роль и не папка библиотеки: роль даёт право на раздел, доступ к объекту сужает его для одного объекта. |
| **Custom role / Своя роль** | Набор прав организации поверх пяти встроенных ролей; только расширяет права. | Не замена встроенной роли. |
| **Audit log / Журнал аудита** | Журнал «кто, что, когда, над чем», который только дополняется и доступен администратору. | Не журнал запросов AI и не метрики. |
| **AI layer / AI-слой** | Выключенный по умолчанию слой подсказок: включается организацией с согласием, лимитами и перечнем функций. | Не источник публикаций: результат всегда черновик. |
| **Report / Отчёт** | Расчёт и выгрузка по данным других областей, без своих таблиц. | Не сохранённый документ. |
| **Upload / Загрузка файла** | Приём файла в объектное хранилище с проверкой типа и размера. | Не материал курса. |
| **Changelog / Что нового** | Журнал изменений для людей, читается из `CHANGELOG.md`. | Не журнал аудита. |

## Реестры типов

Каждый код ниже обязан быть и здесь, и в документе-владельце формата; это проверяет `apps/api/src/common/type-registries.docs.spec.ts`. Новый тип блока, вопроса, события сессии или уведомления без записи в обоих местах ломает CI.

| Реестр (источник в коде) | Коды | Документ формата |
|---|---|---|
| **Block type / Тип блока лонгрида** (`KNOWN_BLOCK_TYPES`) | `paragraph`, `heading`, `list`, `quote`, `note`, `divider`, `code`, `table`, `image`, `attachments`, `audio`, `video`, `section`, `columns`, `tabs`, `accordion`, `flashcards`, `timeline`, `markedimage`, `imagetext`, `dialogue`, `animation`, `character`, `gallery`, `beforeafter`, `counters`, `stepsimage`, `linkpreview`, `embed`, `exercise`, `continue`, `reaction`, `chart`, `diagram`, `iconcards`, `panorama`, `artwork`, `scenario` | [`LONGREAD_ARTICLE_FORMAT.md`](./LONGREAD_ARTICLE_FORMAT.md) |
| **Question type / Тип вопроса теста** (`AssessmentQuestionType`) | `single_choice`, `multiple_choice`, `true_false`, `matching`, `ordering`, `fill_blank`, `short_answer`, `image_drop`, `card_sort`, `hotspot`, `numeric` | [`areas/assessments.md`](./areas/assessments.md) |
| **Checklist session event / Событие сессии чек-листа** (`ChecklistSessionEventType`) | `created`, `rescheduled`, `started`, `paused`, `resumed`, `completed`, `cancelled`, `observer_reassigned`, `reminder_sent`, `location_override`, `feedback_updated`, `score_recalculated`, `observer_marked_unavailable`, `deleted`, `message_sent` | [`CHECKLIST_SESSION_WORKFLOW.md`](./CHECKLIST_SESSION_WORKFLOW.md) |
| **Checklist context field / Поле контекста листа** (`ChecklistContextFieldType`) | `text`, `textarea`, `date` | [`CHECKLIST_SESSION_WORKFLOW.md`](./CHECKLIST_SESSION_WORKFLOW.md) |
| **Notification type / Тип уведомления** (ключи `notifications.types` в переводах) | `assessment_assigned`, `assessment_due_soon`, `assessment_failed`, `assessment_passed`, `assessment_returned`, `assessment_review_due`, `assignment_due_changed`, `assignment_due_soon`, `assignment_new`, `assignment_reminder`, `assignments_overdue`, `course_completed`, `invitation_accepted`, `lesson_answer`, `lesson_question`, `login_locked`, `badge_lost`, `badge_scan_series`, `certificate_expiring`, `escalation_cert`, `escalation_missed`, `escalation_overdue`, `escalation_viol`, `checklist_instance_transferred`, `checklist_session_completed`, `checklist_session_deleted`, `checklist_session_incomplete_after_start_reminder`, `checklist_session_message`, `checklist_session_observer_deactivated`, `checklist_session_observer_unavailable`, `checklist_session_pre_start_reminder`, `checklist_session_rescheduled`, `checklist_session_scheduled`, `checklist_task_accepted`, `checklist_scheduled`, `checklist_task_assigned`, `checklist_task_done`, `checklist_task_returned`, `longread_assigned`, `longread_due_soon`, `longread_feedback_question`, `longread_feedback_reply`, `longread_reset`, `longread_schedule_failed`, `longread_schedule_published`, `manager_overdue_reminder`, `remedial_assigned`, `remedial_recheck`, `remedial_recheck_observer`, `report_ready`, `work_accepted`, `work_returned`, `work_submitted` | [`areas/notifications-delivery.md`](./areas/notifications-delivery.md) |

## Правило применения

Если term в старом prototype, archive или historical document конфликтует с current code vocabulary, historical wording сохраняется как история, а current implementation называется по canonical owner-source. Mass rewrite существующих документов только ради единообразия терминов не требуется.
