# Изоляция организаций / Organization isolation / Ұйымдарды оқшаулау / 组织隔离

- **RU** · Матрица PR 609. У двух организаций есть собственные данные и одинаковые роли. Списки и выгрузки проверяются по строкам, отказ по идентификатору — по контракту API, а запрещённая запись — по состоянию PostgreSQL. «—» означает, что для области нет такой операции.
- **EN** · PR 609 matrix. Both organizations have their own data and matching roles. Tests check returned rows in lists and exports, the API error for denied identifiers, and PostgreSQL state after rejected writes. “—” means the operation does not apply.
- **KK** · PR 609 матрицасы. Екі ұйымның өз деректері және бірдей рөлдері бар. Тесттер тізімдер мен экспорт жолдарын, бөгде идентификаторға API жауабын және қабылданбаған жазудан кейінгі PostgreSQL күйін тексереді. «—» операцияның қолданылмайтынын білдіреді.
- **ZH** · PR 609 矩阵。两个组织各有自己的数据，角色相同。测试核对列表与导出的各行、访问外部标识符时的 API 错误，以及写入被拒后 PostgreSQL 的状态。“—”表示该操作不适用。

## Операции / Operations / Операциялар / 操作

[HTTP] · `organization isolation matrix (PR 609)`.

| Область / Area / Сала / 领域 | Список / List / Тізім / 列表 | Чтение / Read / Оқу / 读取 | Изменение / Write / Өзгерту / 修改 | Экспорт / Export / Экспорт / 导出 | Файл / Download / Жүктеу / 下载 |
| --- | --- | --- | --- | --- | --- |
| Лонгриды / Longreads / Лонгридтер / 长文 | [HTTP] `GET /longreads` | [HTTP] `GET /longreads/:id` · [longread-acceptance][longread] | [HTTP] `PATCH/DELETE /longreads/:id` | [HTTP] `GET /longreads/:id/exchange/export` · [longread-exchange][exchange] | [HTTP] `GET /longreads/:id/files/:fileId/preview` · [longread-files][longread-files] `download` |
| Курсы / Courses / Курстар / 课程 | [HTTP] `GET /courses`, `GET /material-library` | [HTTP] `GET /courses/:id`, `GET /materials/:id` | [HTTP] `POST /courses`, `PATCH/DELETE /courses/:id`, `PATCH/DELETE /materials/:id` | [HTTP] `GET /reports/course-analytics/export` | [HTTP] `GET /materials/:id/download` |
| Тесты / Assessments / Тесттер / 测验 | [HTTP] `GET /assessments` · [assessment-folders][assessment-folders] `library` | [HTTP] `GET /assessments/:id` · [assessment-acceptance][assessments] | [HTTP] `POST /assessments`, `PATCH/DELETE /assessments/:id` · [assessment-acceptance][assessments] `createAttempt` | [assessment-acceptance][assessments] `exportsService.start` | [HTTP] `GET /assessment-images/:id/content`, `GET /assessment-images/:id` |
| Чек-листы / Checklists / Чек-парақтар / 检查表 | [HTTP] `GET /checklists` · [checklist-instance-transfer][transfers] | [HTTP] `GET /checklists/:id` · [checklist-session-report][sessions] | [HTTP] `POST /checklists`, `PATCH/DELETE /checklists/:id` · [checklist-bulk-actions][bulk] | [HTTP] `GET /checklist-sessions/export` · [checklist-manager-analytics][checklist-export] `exportManagerAnalytics` | [checklist-cover][cover] · [checklist-sheet-photos][photos] · [checklist-voice-notes][voice] |
| Пользователи / Users / Пайдаланушылар / 用户 | [HTTP] `GET /users` | [HTTP] `GET /users/:id` | [HTTP] `POST /users`, `PATCH /users/:id` | — | [HTTP] `GET /users/:id/photo` |
| Отчёты / Reports / Есептер / 报表 | [HTTP] `GET /reports/summary`, `GET /reports/course-analytics` | [HTTP] `GET /reports/course-analytics/courses/:courseId`, `GET /reports/course-analytics/users/:userId` | — | [HTTP] `GET /reports/course-analytics/export` | [HTTP] `GET /reports/course-analytics/export?format=csv` |
| Папки / Folders / Қалталар / 文件夹 | [HTTP] `GET /library-folders` · [checklist-folders][checklist-folders] | [HTTP] `GET /library-folders/:id/delete-impact` | [HTTP] `PATCH/DELETE /library-folders/:id` · [assessment-folders][assessment-folders] · [checklist-folders][checklist-folders] | — | — |
| Уведомления / Notifications / Хабарландырулар / 通知 | [HTTP] `GET /notifications`, `GET /notifications/unread-count`, `GET /notification-preferences`, `GET /escalation/rules`, `GET /escalation/log` | — | [HTTP] `PATCH /notifications/:id/read`, `PATCH /notifications/read-all`, `PUT /notification-preferences`, `POST /escalation/rules`, `PATCH/DELETE /escalation/rules/:id`, `POST /escalation/run` · [escalation][escalation] | — | — |
| Рабочие места / Workplaces / Жұмыс орындары / 工作场所 | [HTTP] `GET /workplaces` | [HTTP] `GET /workplaces/resolve/:token`, `GET /workplaces/geo-map`, `GET /workplaces/geo-rules` · [workplaces][workplaces] | [HTTP] `POST /workplaces`, `PATCH/DELETE /workplaces/:id`, `PUT /workplaces/geo-rules` · [workplaces][workplaces] | — | — |

- **RU** · Прежние тесты уже проверяли чтение курсов и пользователей, отчёты и экспорт тестов, обмен лонгридами, файлы лонгридов и чек-листов и видимость папок. Сценарии [HTTP] добавлены в PR 609. Ссылка на картинку теста формируется в пространстве ключей организации запрашивающего, а чужие байты API не возвращает.
- **EN** · Existing tests covered course and user reads, assessment reports and exports, longread exchange, longread and checklist files, and folder visibility. PR 609 adds the [HTTP] scenarios. Assessment image links use the caller’s storage namespace, and the API does not return another organization’s bytes.
- **KK** · Бұрынғы тесттер курстар мен пайдаланушыларды оқуды, тест есептері мен экспортын, лонгридтермен алмасуды, лонгрид пен чек-парақ файлдарын және қалталар көрінуін тексерді. [HTTP] сценарийлері PR 609-да қосылды. Тест суретінің сілтемесі сұраушы ұйымның сақтау кеңістігінде жасалады және API бөгде ұйымның байттарын бермейді.
- **ZH** · 现有测试覆盖课程和用户读取、测验报表与导出、长文交换、长文和检查表文件，以及文件夹的可见性。PR 609 添加了 [HTTP] 场景。测验图片链接使用请求者组织的存储命名空间，API 不返回其他组织的文件内容。

## Контроллеры / Controllers / Контроллерлер / 控制器

| Контроллер / Controller / Контроллер / 控制器 | Область / Area / Сала / 领域 |
| --- | --- |
| `AnalyticsController` | Отчёты / Reports / Есептер / 报表 |
| `AssessmentAttemptWatchController` | Только своя идущая попытка / Own running attempt only / Тек өзінің жүріп жатқан әрекеті / 仅限本人正在进行的作答 |
| `AssessmentAttemptsController` | Тесты и отчёты / Assessments and reports / Тесттер мен есептер / 测验与报表 |
| `AssessmentFoldersController` | Папки тестов / Assessment folders / Тест қалталары / 测验文件夹 |
| `AssessmentImagesController` | Файлы тестов / Assessment files / Тест файлдары / 测验文件 |
| `AssessmentsController` | Тесты / Assessments / Тесттер / 测验 |
| `CertificateCheckController` | Проверка сертификата по номеру только своей организации / Certificate check by number within the session organization only / Сертификатты нөмірі бойынша тексеру тек өз ұйымында / 按编号核验证书仅限本组织 |
| `ChecklistFoldersController` | Папки чек-листов / Checklist folders / Чек-парақ қалталары / 检查表文件夹 |
| `ChecklistsController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistAnalyticsController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistAnswersController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistContentController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistInstancesController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistReferenceController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistSessionConductController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistSessionsController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ChecklistVoiceNotesController` | Чек-листы и отчёты / Checklists and reports / Чек-парақтар мен есептер / 检查表与报表 |
| `ConfirmationController` | Только свой сеанс / Own session only / Тек өз сеансы / 仅限本人会话 |
| `CourseCoverController` | Картинка-обложка курса / Course cover picture / Курс мұқабасының суреті / 课程封面图片 |
| `CourseFeedbackController` | Оценки курсов и вопросы по урокам только своей организации / Course ratings and lesson questions of the session organization only / Курс бағалары мен сабақ сұрақтары тек өз ұйымында / 课程评分和课时提问仅限本组织 |
| `CourseMaterialsController` | Материалы курсов / Course materials / Курс материалдары / 课程资料 |
| `CoursesController` | Курсы / Courses / Курстар / 课程 |
| `GoogleLoginController` | Публичный вход через Google: организация берётся из запроса, отдаётся только её идентификатор клиента / Public Google sign-in of the organization named in the request, only its client ID is answered / Сұраудағы ұйымның Google арқылы кіруі, тек клиент идентификаторы беріледі / 按请求中的组织进行 Google 登录，仅返回其客户端标识 |
| `GoogleSettingsController` | Настройка входа через Google только своей организации / Sign in with Google settings of the session organization only / Google арқылы кіру баптауы тек өз ұйымында / Google 登录设置仅限本组织 |
| `LibraryFoldersController` | Папки библиотеки / Library folders / Кітапхана қалталары / 资料库文件夹 |
| `MyCoursesController` | Только свои курсы в своей организации / Own courses in the session organization only / Өз ұйымындағы өз курстары ғана / 仅限本组织内本人的课程 |
| `OpenMaterialsController` | Открытые человеку материалы своей организации / Materials of the session organization open to the person / Өз ұйымының адамға ашық материалдары / 仅限本组织内向本人开放的资料 |
| `MaterialProjectsController` | Проекты учебных материалов / Learning material projects / Оқу материалдарының жобалары / 学习资料项目 |
| `NotificationTextsController` | Свои тексты писем и уведомлений только своей организации / Own wording of letters and notices of the session organization only / Хаттар мен хабарламалардың өз мәтіндері тек өз ұйымында / 自定义邮件和通知文字仅限本组织 |
| `ObjectAccessController` | Доступ к объекту / Access to an object / Нысанға қолжетімділік / 对象访问权限 |
| `LongreadEntityController` | Лонгриды / Longreads / Лонгридтер / 长文 |
| `LongreadOfflineCheckController` | Проверка сохранённых на устройстве лонгридов только своей организации / Check of longreads saved on a device, session organization only / Құрылғыда сақталған лонгридтерді тек өз ұйымында тексеру / 仅在本组织内核对设备上保存的长文 |
| `LongreadOverviewController` | Аналитика лонгридов / Longread analytics / Лонгрид аналитикасы / 长文分析 |
| `EscalationController` | Эскалации и каналы уведомлений / Escalations and notification channels / Эскалациялар және хабарландыру арналары / 升级与通知渠道 |
| `UserDataController` | Выгрузка, обезличивание и временный доступ только людей своей организации / Export, anonymizing and temporary access of people of the session organization only / Тек өз ұйымының адамдарын жүктеу, иесіздендіру және уақытша қатынасы / 仅限本组织人员的数据导出、匿名化和临时访问 |
| `WorkplacesController` | QR рабочих мест и карта проверок / Workplace QR codes and the check map / Жұмыс орындарының QR кодтары және тексеру картасы / 工作场所二维码与检查地图 |
| `LongreadEntityFilesController` | Файлы лонгридов / Longread files / Лонгрид файлдары / 长文文件 |
| `LongreadExchangeController` | Экспорт лонгридов / Longread export / Лонгрид экспорты / 长文导出 |
| `LongreadFilesController` | Файлы лонгридов в уроках / Longread files in lessons / Сабақтағы лонгрид файлдары / 课时内的长文文件 |
| `LongreadsController` | Лонгриды в уроках / Longreads in lessons / Сабақтағы лонгридтер / 课时内的长文 |
| `NotificationsController` | Уведомления / Notifications / Хабарландырулар / 通知 |
| `ProfileController` | Фотографии пользователей / User photos / Пайдаланушы суреттері / 用户照片 |
| `ReportsController` | Отчёты / Reports / Есептер / 报表 |
| `UsersController` | Пользователи / Users / Пайдаланушылар / 用户 |

## Исключения / Exceptions / Ерекшеліктер / 例外

| Контроллер / Controller / Контроллер / 控制器 | Причина / Reason / Себеп / 原因 |
| --- | --- |
| `AiController` | Операции ИИ / AI operations / ЖИ операциялары / AI 操作 |
| `AssessmentFeedbackTemplatesController` | Шаблоны форм обратной связи / Feedback form templates / Кері байланыс үлгілері / 反馈表模板 |
| `AssessmentQuestionsController` | Банк вопросов и варианты / Question bank and options / Сұрақтар банкі мен жауап нұсқалары / 题库与选项 |
| `AssignmentsController` | Назначение обучения / Learning assignments / Оқуды тағайындау / 学习任务分配 |
| `AuditLogController` | Журнал аудита / Audit log / Аудит журналы / 审计日志 |
| `AuthController` | Вход и сессии / Authentication and sessions / Кіру және сеанстар / 认证与会话 |
| `AuthCardsController` | Вход и сессии / Authentication and sessions / Кіру және сеанстар / 认证与会话 |
| `AuthRecoveryController` | Вход и сессии / Authentication and sessions / Кіру және сеанстар / 认证与会话 |
| `AuthSecondFactorController` | Вход и сессии / Authentication and sessions / Кіру және сеанстар / 认证与会话 |
| `CertificatesController` | Сертификаты / Certificates / Сертификаттар / 证书 |
| `ChangelogController` | Публикация списка изменений продукта / Product changelog publication / Өнім өзгерістерінің тізімін жариялау / 产品更新日志发布 |
| `ChecklistSelfController` | Место своей проверки: проверка ищется по организации и исполнителю из сессии / Place of a self-filled check: found by the organization and executor of the session / Өз тексеруінің орны: сессиядағы ұйым мен орындаушы бойынша ізделеді / 自查地点：按会话中的组织和执行人查找 |
| `ChecklistSchedulesController` | Повтор чек-листа: расписание ищется по организации из сессии, получатели — только своей организации / Checklist repeat: the schedule is found by the session organization, recipients only of that organization / Чек-листті қайталау: кесте сессиядағы ұйым бойынша ізделеді, алушылар тек өз ұйымынан / 检查表重复计划：按会话组织查找，接收人仅限本组织 |
| `ChecklistTasksController` | Задачи по замечаниям проверки: поиск по организации из сессии, видят исполнитель, проверявший и их руководитель / Tasks for findings: looked up by the session organization; seen by the assignee, the inspector and their manager / Тексеру ескертулері бойынша тапсырмалар: сессиядағы ұйым бойынша ізделеді / 检查问题任务：按会话组织查找，执行人、检查人及其主管可见 |
| `ChecklistPublicController` | Гостевой доступ по ключу без учётной записи организации / Guest key access without an organization account / Ұйым тіркелгісінсіз кілтпен кіру / 无组织账号的访客密钥访问 |
| `CustomRolesController` | Настройка ролей / Role configuration / Рөлдерді баптау / 角色配置 |
| `RoleRightsController` | Матрица прав и роли только своей организации / Rights matrix and roles of the session organization only / Құқықтар кестесі мен рөлдер тек өз ұйымында / 权限矩阵和角色仅限本组织 |
| `DepartmentManagersController` | Руководители подразделений / Department managers / Бөлім басшылары / 部门主管 |
| `DepartmentMembershipsController` | Членство в подразделениях / Department membership / Бөлім мүшелігі / 部门成员关系 |
| `DepartmentsController` | Подразделения / Departments / Бөлімдер / 部门 |
| `EmployeeCardController` | Карточка сотрудника и история структуры / Employee record and structure history / Қызметкер картасы және құрылым тарихы / 员工档案与组织结构历史 |
| `GroupsController` | Учебные группы / Learning groups / Оқу топтары / 学习小组 |
| `JobMonitorController` | Фоновые задачи своей организации и общие проходы / Own organization background jobs and system passes / Өз ұйымының фондық тапсырмалары мен ортақ өтулер / 本组织的后台任务与系统任务 |
| `StorageCheckController` | Сверка файлов только своей организации / File comparison within the session organization only / Файлдарды салыстыру тек өз ұйымында / 仅核对本组织文件 |
| `BiPublicController` | Выгрузка для BI по ключу организации / BI export by an organization key / Ұйым кілті бойынша BI жүктеу / 按组织密钥的 BI 导出 |
| `HealthController` | Состояние сервиса / Service health / Қызмет күйі / 服务健康状态 |
| `LearnerDashboardController` | Сводка личного обучения / Personal learning dashboard / Жеке оқу жиынтығы / 个人学习面板 |
| `LessonsController` | Управление уроками курса / Course lesson management / Курс сабақтарын басқару / 课程课时管理 |
| `LongreadAccessController` | Каталог и правила автоназначения / Catalog and automatic assignment rules / Каталог пен автоматты тағайындау ережелері / 目录与自动分配规则 |
| `LongreadAssignmentsController` | Выдача доступа, назначение и аналитика чтения / Grants, assignments and reading analytics / Рұқсаттар, тағайындаулар және оқу талдауы / 授权、分配与阅读分析 |
| `LongreadInteractionsController` | События и обратная связь по чтению / Reading events and feedback / Оқу оқиғалары мен кері байланыс / 阅读事件与反馈 |
| `LongreadScheduleController` | Публикация лонгрида по расписанию / Planned publishing of a longread / Лонгридті кесте бойынша жариялау / 长文定时发布 |
| `LongreadSavedBlocksController` | Свои блоки авторов для других лонгридов / Authors' own blocks for other longreads / Авторлардың басқа лонгридтерге арналған өз блоктары / 作者自存的长文区块 |
| `LongreadCommentsController` | Комментарии коллег у блоков черновика / Colleagues' comments on draft blocks / Нобай блоктарындағы әріптестер пікірі / 草稿区块上的同事评论 |
| `LongreadReactionsController` | Реакции читателей в лонгриде / Longread reader reactions / Лонгридтегі оқырман реакциялары / 长文读者表情反应 |
| `ManagerController` | Сводка и настройки команды руководителя / Manager team dashboard and settings / Басшы тобының жиынтығы мен баптаулары / 主管团队面板与配置 |
| `MaterialMalwareScanController` | Служебный приём вердиктов сканера / Scanner callback / Сканер нәтижесін қабылдау / 扫描器回调 |
| `MePermissionsController` | Права текущей учётной записи / Current account permissions / Ағымдағы тіркелгі рұқсаттары / 当前账号权限 |
| `MembershipsController` | Роли и членство в организации / Organization roles and membership / Ұйым рөлдері мен мүшелігі / 组织角色与成员关系 |
| `MetricsController` | Служебные метрики / Service metrics / Қызмет метрикалары / 服务指标 |
| `OpenApiController` | Описание API / API description / API сипаттамасы / API 说明 |
| `OrgExternalReferencesController` | Внешние идентификаторы оргструктуры / Organization structure external references / Ұйым құрылымының сыртқы идентификаторлары / 组织结构外部引用 |
| `OrgWorkspaceController` | Экран оргструктуры: подразделения, сотрудники и переносы берутся только из организации сессии, чужой идентификатор даёт 404 / Organization screen: departments, people and transfers only of the session organization, a foreign identifier gives 404 / Ұйым экраны: бөлімшелер, қызметкерлер және ауыстырулар тек сессиядағы ұйымнан / 组织页面：部门、人员和调动仅限会话组织 |
| `OrgPositionsController` | Должности и их курсы только своей организации, назначение идёт только своим сотрудникам / Positions and their courses of the session organization only, courses are assigned to its own people / Лауазымдар мен олардың курстары тек өз ұйымында / 职位及其课程仅限本组织，课程只分配给本组织员工 |
| `OrgInsightsController` | Компетенции и снимки оргструктуры / Competencies and structure snapshots / Құзыреттер және құрылым көшірмелері / 能力与结构快照 |
| `AssignmentProgressController` | Ручной ход назначения: назначение ищется только в организации из сессии / Manual assignment progress: the assignment is looked up only in the session organization / Тағайындау барысын қолмен енгізу: тағайындау тек сессиядағы ұйымнан ізделеді / 手动记录进度：只在会话组织内查找指派 |
| `WorkSubmissionsController` | Практические работы: урок, работа и файл ищутся только в организации из сессии / Practical work: the lesson, submission and file are looked up only in the session organization / Практикалық жұмыстар: сабақ, жұмыс және файл тек сессиядағы ұйымнан ізделеді / 实践作业：课程、作业和文件只在会话组织内查找 |
| `AssignmentRulesController` | Правила автоназначения курсов: все запросы по организации из сессии, подразделение, должность и курсы проверяются на принадлежность организации / Course auto-assignment rules: every query is scoped to the session organization, department, position and courses are checked to belong to it / Курстарды автоматты тағайындау ережелері: барлық сұраныс сессиядағы ұйыммен шектеледі / 课程自动分配规则：所有查询都限定在会话组织内 |
| `OrgStructureAdminController` | Администрирование оргструктуры / Organization structure administration / Ұйым құрылымын басқару / 组织结构管理 |
| `OrganizationsController` | Регистрация и настройки организаций / Organization registration and settings / Ұйымдарды тіркеу және баптау / 组织注册与配置 |
| `AccountsController` | Пространства аккаунта: список и действия владельца только в пределах своего аккаунта, чужой аккаунт даёт 404 / Account spaces: the owner works only inside their own account, another account gets 404 / Аккаунт кеңістіктері: иесі тек өз аккаунты ішінде жұмыс істейді / 账号空间：所有者只能在自己的账号内操作 |
| `PositionCoursesController` | Связи должностей с курсами / Position-to-course mappings / Лауазымдар мен курстар байланысы / 岗位与课程关联 |
| `PositionsController` | Должности / Positions / Лауазымдар / 岗位 |
| `ProgressController` | Учёт прохождения / Learning progress tracking / Оқу ілгерілеуін есепке алу / 学习进度跟踪 |
| `ReportingLinesController` | Связи подчинения / Reporting relationships / Бағыну байланыстары / 汇报关系 |
| `StandaloneAssessmentsController` | Назначение и выдача доступа к самостоятельным тестам / Standalone assessment assignments and grants / Дербес тесттерді тағайындау және рұқсат беру / 独立测验分配与授权 |
| `TelegramWebhookController` | Служебный вебхук Telegram / Telegram service webhook / Telegram қызметтік вебхугы / Telegram 服务回调 |
| `UndoController` | Возврат своего удаления: запись ищется по организации и человеку из сессии / Taking back one’s own deletion: found by the organization and person of the session / Өз жоюын қайтару: сессиядағы ұйым мен адам бойынша ізделеді / 撤销本人的删除：按会话中的组织和用户查找 |
| `UserFieldsController` | Определения дополнительных полей / Custom field definitions / Қосымша өріс анықтамалары / 自定义字段定义 |

[HTTP]: ../../apps/api/src/integration/api.database-smoke.spec.ts
[longread]: ../../apps/api/src/integration/longread-acceptance.database.spec.ts
[exchange]: ../../apps/api/src/integration/longread-exchange.database.spec.ts
[longread-files]: ../../apps/api/src/integration/longread-files.database.spec.ts
[assessments]: ../../apps/api/src/integration/assessment-acceptance.database.spec.ts
[assessment-folders]: ../../apps/api/src/integration/assessment-folders.database.spec.ts
[checklist-folders]: ../../apps/api/src/integration/checklist-folders.database.spec.ts
[transfers]: ../../apps/api/src/integration/checklist-instance-transfer.database.spec.ts
[escalation]: ../../apps/api/src/integration/escalation.database.spec.ts
[workplaces]: ../../apps/api/src/integration/workplaces.database.spec.ts
[sessions]: ../../apps/api/src/integration/checklist-session-report.database.spec.ts
[bulk]: ../../apps/api/src/integration/checklist-bulk-actions.database.spec.ts
[checklist-export]: ../../apps/api/src/integration/checklist-manager-analytics.database.spec.ts
[cover]: ../../apps/api/src/integration/checklist-cover.database.spec.ts
[photos]: ../../apps/api/src/integration/checklist-sheet-photos.database.spec.ts
[voice]: ../../apps/api/src/integration/checklist-voice-notes.database.spec.ts
