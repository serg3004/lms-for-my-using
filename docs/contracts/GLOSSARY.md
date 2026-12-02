# Glossary

Этот glossary намеренно короткий: он устраняет только повторяющиеся терминологические конфликты. Он не является inventory ролей, permissions или data model (для неё см. [`DOMAIN_MODEL_MAP.md`](./DOMAIN_MODEL_MAP.md)). Current implementation facts по-прежнему проверяются по canonical owner-sources из [`docs/README.md`](../README.md).

| Термин | Current meaning | Что не следует подразумевать |
|---|---|---|
| **Mentor / Наставник / `mentor`** | Текущее техническое имя отдельной роли. Набор ролей принадлежит Prisma/shared role constants, permissions — `rolePolicies`/guards. Контекст решения: [`ADR_CURATOR_ROLE.md`](../architecture/adr/ADR_CURATOR_ROLE.md). | Не считать синонимом `instructor` и не выводить permissions из слова «наставник». |
| **Curator / Куратор** | Legacy/ambiguous product wording, сохранённое в historical context и ADR. В current technical role set имя `curator` не является canonical role name. | Не создавать enum/permission `curator` по старому тексту и не заменять им `mentor` или `instructor` без нового решения. |
| **Instructor / Инструктор / `instructor`** | Текущее техническое имя instructor-role. Workspace/course semantics описываются current contracts, например [`INSTRUCTOR_WORKSPACE.md`](./INSTRUCTOR_WORKSPACE.md), а permissions принадлежат code owner-sources. | Не использовать как общий перевод для любого reviewer/mentor. |
| **Learner / Ученик / Student / `learner`** | `learner` — canonical technical role name в schema/API/code. «Ученик»/student допустимы как human-facing product wording, если контекст не требует literal enum value. | Не вводить отдельную technical role `student` только из UI/продуктового текста. |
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
| **Progress / Прохождение, Attempt / Попытка** | Прогресс считается по месту (курс или самостоятельно); попытка это одно прохождение теста со снимком ответов. | Отключение материала от курса прогресс не стирает. |
| **Reader mark / Закладка, заметка читателя** | Личная закладка, цвет и заметка читателя лонгрида; видны только владельцу и переживают сброс чтения ([`ADR_LONGREAD_READER_MARKS.md`](../architecture/adr/ADR_LONGREAD_READER_MARKS.md)). | Не комментарий для автора и не часть аналитики. |
| **Longread editor lease / Пометка редактирования лонгрида** | Временная пометка с именем автора у главы или блока. Продлевается при работе в редакторе и снимается при выходе или по истечении двух минут. | Для разрешения конфликта черновика сервер сравнивает ревизии. |
| **Longread template / Шаблон лонгрида** | Готовая структура лонгрида (главы, порядок блоков, настройки, оформление) для нового лонгрида; встроенные шаблоны есть в коде, свои шаблоны организация сохраняет из лонгрида. Файлы, тесты, результаты и личные данные в шаблон не попадают. | Не шаблон блока и не копия лонгрида: созданный лонгрид с шаблоном не связан. |
| **Exchange code / Код обмена** | Временный код (24 часа), по которому лонгрид копируют из одной организации в другую. | Не ссылка для чтения. |
| **Checklist instance / session** | Экземпляр это запуск чек-листа по снимку шаблона; сессия это проверка конкретного человека с событиями и оценкой. | Правка шаблона не меняет начатые экземпляры. |
| **Outbox** | Таблица событий, записываемых вместе с изменением и публикуемых фоновой задачей; основа уведомлений. | Не журнал доставки (это `MessageDelivery`). |

## Правило применения

Если term в старом prototype, archive или historical document конфликтует с current code vocabulary, historical wording сохраняется как история, а current implementation называется по canonical owner-source. Mass rewrite существующих документов только ради единообразия терминов не требуется.
