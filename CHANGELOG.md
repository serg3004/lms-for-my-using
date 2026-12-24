# Changelog

Entries go newest first. Every entry is one heading and four lines, one per language.

    ## PR <number or range> · <Added | Changed | Fixed | Security> · <title>

    - RU · ...
    - EN · ...
    - KK · ...
    - ZH · ...

The text says what is new for the user and, when needed, what an administrator should check. It never contains personal data, keys or links with tokens. The format is checked by `scripts/changelog.test.mjs`; administrators read the same file on the "What's new" page of the app.

## PR 1328 · Changed · Общий каркас страниц списков (шаг 28.29.2)

- RU · Страницы «Группы», «Должности», «Уроки», «Роли», «Результаты», «Курсы», «Материалы», «Роли и права» и четыре страницы ученика («Назначения», «Тесты», «Курсы», «Уроки») теперь используют общий код экрана загрузки, окон и кнопок «Отмена / Сохранить»; таблицы папок у курсов, назначений, материалов, лонгридов и у тестов сведены в одну. Для пользователей ничего не меняется: внешний вид и поведение те же, код стал короче и его проще менять.
- EN · The pages Groups, Positions, Lessons, Roles, Results, Courses, Materials, Roles and permissions and the four learner pages (Assignments, Tests, Courses, Lessons) now share one piece of code for the loading screen, the windows and the Cancel / Save buttons; the folder tables of courses, assignments, materials, longreads and tests are merged into one. Nothing changes for users: the look and behaviour stay the same, the code is shorter and easier to change.
- KK · «Топтар», «Лауазымдар», «Сабақтар», «Рөлдер», «Нәтижелер», «Курстар», «Материалдар», «Рөлдер мен құқықтар» беттері және оқушының төрт беті («Тапсырмалар», «Тестілер», «Курстар», «Сабақтар») енді жүктеу экранына, терезелерге және «Бас тарту / Сақтау» түймелеріне ортақ кодты пайдаланады; курстар, тапсырмалар, материалдар, лонгридтер және тесттер қалталарының кестелері біреуге біріктірілді. Пайдаланушылар үшін ештеңе өзгермейді: сыртқы түрі мен әрекеті бұрынғыдай, код қысқарды және өзгертуге оңай.
- ZH · “小组”“岗位”“课程内容”“角色”“结果”“课程”“资料”“角色与权限”页面以及学员的四个页面（“任务”“测验”“课程”“课时”）现在共用加载界面、弹窗和“取消/保存”按钮的同一段代码；课程、任务、资料、长文和测验的文件夹表格合并为一个。对用户没有变化：外观和行为保持不变，代码更短、更易修改。

## PR 1327 · Added · Ограждение против роста кода (шаг 28.29.1)

- RU · В проверки каждого PR добавлено «ограждение размера кода»: новый файл не может быть длиннее 300 строк, функция длиннее 60 строк, иметь больше 15 ветвлений, 5 параметров и вложенность глубже 4. Старые файлы, которые уже нарушают правила, записаны в список и могут только уменьшаться. Повторяющийся код тоже не может расти. Для пользователей ничего не меняется, это защита от раздувания кода.
- EN · Every pull request now runs a "code size ratchet": a new file may not exceed 300 lines, a function 60 lines, 15 branches, 5 parameters or nesting deeper than 4. Old files that already break the rules are listed and may only get smaller. Repeated code may not grow either. Nothing changes for users; it protects the code from bloating.
- KK · Әр PR тексерісіне «код көлемін шектеу» қосылды: жаңа файл 300 жолдан, функция 60 жолдан, 15 тармақтан, 5 параметрден және 4 деңгейден артық ұялаудан аспауы керек. Ережені бұзатын ескі файлдар тізімге жазылған және тек кішірейе алады. Қайталанатын код та өспейді. Пайдаланушылар үшін ештеңе өзгермейді, бұл кодтың ісінуінен қорғайды.
- ZH · 每个拉取请求现在都会运行“代码体量棘轮”：新文件不得超过 300 行，函数不得超过 60 行、15 个分支、5 个参数，嵌套不得超过 4 层。已违反规则的旧文件被列入清单，只能变小。重复代码也不能增加。对用户没有变化，这是防止代码膨胀的保护。

## PR 1324 · Added · Сверка с эталоном (шаг 28.0)

- RU · Появилась автоматическая сверка приложения с эталоном «Управление обучением»: для каждого экрана и окна проверяются состав, вид в трёх размерах и четырёх режимах темы, четыре языка, пункты меню и доступ по ролям. Таблица со всеми расхождениями и шагом плана, который каждое закроет, лежит в apps/e2e/parity-tests/PARITY_REPORT.md. Проверка входит в обязательные проверки GitHub (job «Сверка с эталоном»); для пользователей ничего не меняется.
- EN · An automatic comparison of the app with the reference «Управление обучением» was added: for every screen and window it checks the composition, the look in three sizes and four theme modes, the four languages, the menu items and the access by role. The table of all gaps with the plan step that closes each one is in apps/e2e/parity-tests/PARITY_REPORT.md. The check is one of the required GitHub checks (job «Сверка с эталоном»); nothing changes for users.
- KK · Қосымшаны «Управление обучением» эталонымен автоматты түрде салыстыру қосылды: әр экран мен терезе үшін құрамы, үш өлшемдегі және төрт тақырып режиміндегі көрінісі, төрт тіл, мәзір тармақтары және рөлдер бойынша қолжетімділік тексеріледі. Барлық айырмашылықтар мен әрқайсысын жабатын жоспар қадамы бар кесте apps/e2e/parity-tests/PARITY_REPORT.md файлында. Тексеру GitHub-тың міндетті тексерулеріне кіреді («Сверка с эталоном» job); пайдаланушылар үшін ештеңе өзгермейді.
- ZH · 新增应用与样板“Управление обучением”的自动比对：对每个界面和窗口检查构成、三种尺寸与四种主题模式下的外观、四种语言、菜单项以及按角色的访问权限。包含所有差异及对应计划步骤的表格位于 apps/e2e/parity-tests/PARITY_REPORT.md。该检查属于 GitHub 的必需检查（任务“Сверка с эталоном”）；对用户没有变化。

## PR 1326 · Fixed · Тест завершения урока больше не путает отметку соседнего урока

- RU · Браузерный тест «ученик завершает курс урок за уроком» иногда падал: на странице второго урока в боковом списке уже виден «Урок завершён» для первого, и тест считал, что второй урок уже сохранён. Теперь он ждёт, пока изменится кнопка самого урока. Для пользователей ничего не меняется.
- EN · The browser test "a learner finishes a course lesson by lesson" sometimes failed: on the second lesson page the side list already shows "Lesson completed" for the first one, so the test assumed the second lesson was already saved. It now waits for the lesson's own button to change. Nothing changes for users.
- KK · «Оқушы курсты сабақтап аяқтайды» браузерлік тесті кейде құлайтын: екінші сабақ бетінде бүйір тізімде бірінші сабақ үшін «Сабақ аяқталды» көрініп тұрады, тест екінші сабақ сақталды деп ойлайтын. Енді тест сабақтың өз батырмасының өзгеруін күтеді. Пайдаланушылар үшін ештеңе өзгермейді.
- ZH · “学员逐课完成课程”的浏览器测试有时会失败：第二节课页面的侧边列表已显示第一节课“课程已完成”，测试误以为第二节课已保存。现在测试等待本节课自己的按钮变化。对用户没有变化。

## PR 1325 · Fixed · Тест снимка структуры больше не зависит от соседних тестов

- RU · Браузерный тест «снимок структуры организации» иногда падал на основной ветке: другие тесты в это же время добавляли подразделения, и «структура не менялась» не выполнялось. Тест теперь проверяет сохранение и сравнение снимка, а не отсутствие чужих изменений. Для пользователей ничего не меняется.
- EN · The browser test for the organization structure snapshot sometimes failed on the main branch: other tests were adding departments at the same time, so "the structure has not changed" did not hold. The test now checks that the snapshot is saved and compared, not that nobody else changed anything. Nothing changes for users.
- KK · Ұйым құрылымының снимогы туралы браузерлік тест кейде негізгі тармақта құлап қалатын: сол уақытта басқа тесттер бөлімдер қосатын, сондықтан «құрылым өзгермеді» орындалмайтын. Енді тест снимоктың сақталуы мен салыстырылуын тексереді. Пайдаланушылар үшін ештеңе өзгермейді.
- ZH · 组织结构快照的浏览器测试在主分支上有时会失败：其他测试同时在添加部门，“结构未变化”不成立。现在测试检查快照是否保存并与现状比较，而不是检查是否没有别人改动。对用户没有变化。

## PR 1323 · Fixed · Две отметки подряд в аналитике чек-листа больше не теряются

- RU · В аналитике одного чек-листа при быстром выборе нескольких критериев подряд первая отметка иногда терялась; теперь выбор считается по адресной строке, и обе отметки остаются.
- EN · In the analytics of one checklist, when several criteria were ticked quickly one after another, the first tick was sometimes lost; the choice is now taken from the address bar and both ticks stay.
- KK · Бір чек-лист аналитикасында бірнеше өлшемді жылдам қатарынан белгілегенде бірінші белгі кейде жоғалатын; енді таңдау мекенжай жолынан алынады және екі белгі де сақталады.
- ZH · 在单个检查清单的分析中，快速连续勾选多个标准时，第一个勾选有时会丢失；现在选择以地址栏为准，两个勾选都会保留。

## PR 1322 · Changed · Единая оболочка для всех ролей (шаг 28.1)

- RU · Администратор, руководитель, инструктор и наставник теперь работают в одной оболочке, как в эталоне: меню по разделам с красными числами (ещё не входили, просрочено, ждут проверки), точкой у свёрнутого раздела и полосой «Хранилище»; верхняя панель с окном «Поиск по всему» (Ctrl K), горячими клавишами и туром; внизу «Отменить» после архивации и удаления, где это можно вернуть; на телефоне нижняя панель и шапка из значков. Страница, статус и сортировка списков пользователей и курсов сохраняются в адресе, а «Назад» возвращает к тому же месту. Пока страница загружается, показывается заглушка, при ошибке есть «Повторить», «Назад» и номер запроса. Роль «Менеджер» везде называется «Руководитель». Администратору ничего включать не нужно.
- EN · The administrator, manager, instructor and mentor now work in one shell, as in the reference: a sectioned menu with red numbers (not signed in yet, overdue, waiting for review), a dot on a folded section and a «Storage» strip; a top bar with the «Search everything» window (Ctrl K), hotkeys and a tour; an «Undo» toast after archiving or deleting where it can be taken back; on a phone a bottom bar and a header of icons. The page, status and sort of the user and course lists are kept in the address, and «Back» returns to the same place. While a page loads a placeholder is shown; on an error there are «Try again», «Back» and a request number. The «Manager» role is called «Руководитель» in Russian everywhere. Nothing needs to be switched on.
- KK · Әкімші, басшы, нұсқаушы және тәлімгер енді эталондағыдай бір қабықта жұмыс істейді: қызыл сандары (әлі кірмегендер, мерзімі өткендер, тексеруді күтетіндер), жиналған бөлімдегі нүктесі және «Қойма» жолағы бар бөлімдерге бөлінген мәзір; «Бәрінен іздеу» терезесі (Ctrl K), жылдам пернелер және тур бар жоғарғы панель; қайтаруға болатын жерде мұрағаттау мен жоюдан кейін «Болдырмау»; телефонда төменгі панель және белгішелерден тұратын тақырып. Пайдаланушылар мен курстар тізімінің беті, күйі және сұрыптауы мекенжайда сақталады, «Артқа» сол орынға қайтарады. Бет жүктелгенше толтырғыш көрсетіледі, қате болса «Қайталау», «Артқа» және сұраныс нөмірі шығады. Ештеңені қосу қажет емес.
- ZH · 管理员、负责人、讲师和导师现在使用与样板一致的同一个界面：按分区的菜单带红色数字（尚未登录、已逾期、待检查）、折叠分区上的小圆点和“存储”条；顶部栏有“搜索全部”窗口（Ctrl K）、快捷键和导览；在可以撤回的地方，归档或删除后底部出现“撤销”；手机上有底部栏和图标式顶栏。用户和课程列表的页码、状态和排序保存在地址中，“返回”会回到原处。页面加载时显示占位，出错时有“重试”“返回”和请求编号。无需任何设置。

## PR 1321 · Changed · План 28: убраны шаги с платными сервисами и чужими аккаунтами

- RU · Из плана 28 по слову владельца убраны шаги 28.16 (копии Railway), 28.18 (выкладка и наблюдение), 28.23 (HRIS, SSO, SCORM), 28.24 (продажи), 28.25 (другие площадки) и 28.26 (ИИ); порядок выполнения обновлён.
- EN · By the owner's decision, steps 28.16 (Railway backups), 28.18 (release and monitoring), 28.23 (HRIS, SSO, SCORM), 28.24 (sales), 28.25 (other platforms) and 28.26 (AI) were removed from plan 28; the execution order was updated.
- KK · Иесінің шешімімен 28-жоспардан 28.16 (Railway көшірмелері), 28.18 (шығарылым және бақылау), 28.23 (HRIS, SSO, SCORM), 28.24 (сатылым), 28.25 (басқа алаңдар) және 28.26 (ЖИ) қадамдары алынды; орындау реті жаңартылды.
- ZH · 根据所有者的决定，从计划28中移除了步骤28.16（Railway备份）、28.18（发布与监控）、28.23（HRIS、SSO、SCORM）、28.24（销售）、28.25（其他平台）和28.26（AI）；执行顺序已更新。

## PR 1319 · Changed · План 28: часть Б (план V9 и чистота кода)

- RU · В план «Стадия 28» добавлена часть Б: шаги 28.16–28.29 (защита данных, права и изоляция организаций, архитектура, версии курсов, подключения, продажи, площадки, ИИ, замеры, чистота кода), порядок выполнения, разбор плана V9 и замер качества кода. Приложение не меняется.
- EN · Added part B to the "Stage 28" plan: steps 28.16–28.29 (data protection, rights and organization isolation, architecture, course versions, integrations, sales, platforms, AI, measurements, code health), the order of work, the review of the V9 plan and the code quality measurement. The app does not change.
- KK · «28-кезең» жоспарына Б бөлімі қосылды: 28.16–28.29 қадамдары (деректерді қорғау, құқықтар мен ұйымдарды оқшаулау, архитектура, курс нұсқалары, байланыстар, сату, алаңдар, жасанды интеллект, өлшемдер, код тазалығы), орындалу реті, V9 жоспарының талдауы және код сапасын өлшеу. Қолданба өзгермейді.
- ZH · 在“第28阶段”计划中新增B部分：步骤28.16–28.29（数据保护、权限与组织隔离、架构、课程版本、集成、销售、平台、人工智能、测量、代码整洁），并加入执行顺序、对V9计划的审查和代码质量测量。应用本身不变。

## PR 1318 · Changed · Снимки образца: роли, тема «Для слабовидящих», все размеры

- RU · К образцу «Управление обучением» добавлены снимки страниц всех ролей, темы «Для слабовидящих» и недостающих размеров окон и студии, а также скрипт съёмки. Для пользователей приложение не меняется.
- EN · Added reference snapshots for the pages of every role, the high-contrast theme and the missing sizes of dialogs and studio, plus the capture script. The app itself does not change for users.
- KK · Үлгіге барлық рөлдердің беттерінің, «Нашар көретіндерге» тақырыбының және терезелер мен студияның жетіспейтін өлшемдерінің суреттері қосылды, сондай-ақ түсіру скрипті. Қолданушылар үшін қолданба өзгермейді.
- ZH · 为样板补充了所有角色页面、“适合视力不佳者”主题以及对话框和工作室缺失尺寸的截图，并添加了截图脚本。应用本身对用户没有变化。

## PR 1317 · Changed · План приведения приложения к виду артефакта

- RU · Добавлен план «Стадия 28»: пошаговая сверка всех страниц, ролей, окон и тем с артефактом «Управление обучением». Для пользователей ничего не меняется, изменения придут по шагам плана.
- EN · Added the "Stage 28" plan: a step-by-step comparison of all pages, roles, dialogs and themes with the "Learning management" reference. Nothing changes for users yet; changes arrive step by step.
- KK · «28-кезең» жоспары қосылды: барлық беттерді, рөлдерді, терезелер мен тақырыптарды «Оқуды басқару» үлгісімен қадам-қадаммен салыстыру. Қолданушылар үшін әзірге ештеңе өзгермейді.
- ZH · 新增“第28阶段”计划：将所有页面、角色、对话框和主题与“学习管理”样板逐步对照。目前对用户没有变化，改动将按步骤陆续上线。

## PR 1316 · Changed · Верхняя панель, пространства и главная как в образце

- RU · Профиль в верхней панели открывает окно «Сменить аккаунт» (пользователь слева, портал, роли справа), значок настроек — шестерёнка, тема называется «Для слабовидящих», пространство выбирается списком с галочкой. Страница «Пространства» с цветными карточками и окно «Новое пространство» с цветом и первым администратором. На главной дата над заголовком, период кнопками, цветные полосы воронки.
- EN · The profile button in the top bar opens the «Switch account» window (people on the left, portal and roles on the right), the settings icon is a gear, the theme is called «For low vision», and the space is picked from a list with a check mark. The Spaces page has coloured cards and the «New space» window has a colour and a first administrator. The home page shows the date above the title, the period as buttons and coloured funnel bars.
- KK · Жоғарғы панельдегі профиль «Аккаунтты ауыстыру» терезесін ашады (сол жақта адамдар, оң жақта портал мен рөлдер), баптау белгісі — тісті доңғалақ, тақырып «Нашар көретіндерге» деп аталады, кеңістік белгісі бар тізімнен таңдалады. «Кеңістіктер» бетінде түрлі-түсті карточкалар, «Жаңа кеңістік» терезесінде түс пен алғашқы әкімші бар. Басты бетте тақырып үстінде күні, кезең батырмалармен, воронка жолақтары түрлі-түсті.
- ZH · 顶部栏的头像按钮会打开“切换账号”窗口（左侧是人员，右侧是门户和角色），设置图标改为齿轮，主题名称为“适合视力不佳者”，空间可从带对勾的列表中选择。“空间”页面使用彩色卡片，“新建空间”窗口可选颜色并填写第一位管理员。首页标题上方显示日期，周期改为按钮，漏斗条为彩色。

## PR 1315 · Changed · Портал ученика по новому образцу

- RU · Кабинет ученика переделан: общее меню и верхняя панель, «Мой портал» с кольцом прогресса и кнопкой «Продолжить», карточки в «Моих курсах», «Моих тестах» и «Сертификатах», материалы всех курсов с поиском и понятные «Уведомления».
- EN · The learner's portal is rebuilt: shared menu and top bar, «My portal» with a progress ring and a «Continue» button, cards in «My courses», «My tests» and «Certificates», materials of all courses with search and clearer «Notifications».
- KK · Оқушы кабинеті жаңартылды: ортақ мәзір мен жоғарғы панель, прогресс шеңбері және «Жалғастыру» түймесі бар «Менің порталым», «Курстарым», «Тесттерім» және «Сертификаттар» карточкалары, іздеуі бар барлық курс материалдары және түсінікті «Хабарламалар».
- ZH · 学员门户已重做：统一的菜单和顶栏，带进度环和“继续”按钮的“我的门户”，“我的课程”“我的测验”“证书”卡片，可搜索的全部课程资料，以及更清晰的“通知”。

## PR 1314 · Fixed · Окна «Новое пространство» и «Управление»

- RU · Окна создания и правки пространства стали по размеру окна: текст больше не прилипает к краю, лишней горизонтальной прокрутки нет.
- EN · The «New space» and «Manage» windows now fit the window: the text no longer sticks to the edge and there is no extra horizontal scroll.
- KK · «Жаңа кеңістік» және «Басқару» терезелері терезе өлшеміне сай болды: мәтін шетке жабыспайды, артық көлденең айналдыру жоқ.
- ZH · “新空间”和“管理”窗口现在与窗口大小匹配：文字不再贴边，也没有多余的横向滚动。

## PR 1313 · Added · Пространства аккаунта

- RU · В меню появился раздел «Аккаунт» → «Пространства». Владелец аккаунта создаёт новые пустые пространства (название и цвет), переименовывает и перекрашивает их, приглашает и снимает администраторов, архивирует и возвращает пространства и входит в любое из них. Кружок с названием организации вверху тоже переключает пространства. Данные пространств не пересекаются. «Удалить» значит архивировать: данные остаются, пространство можно вернуть, а вход в него закрывается. Администратор без прав владельца видит только своё пространство. Выкладка применяет миграцию автоматически; у каждой существующей организации появляется свой аккаунт, его владелец это самый ранний активный администратор.
- EN · The menu has a new section «Account» → «Spaces». The account owner creates new empty spaces (name and colour), renames and recolours them, invites and removes administrators, archives and restores spaces and enters any of them. The organization chip at the top switches spaces too. Spaces never share data. «Delete» means archive: the data stays, the space can be restored and sign-in to it is closed. An administrator who is not the owner sees only their own space. The release applies the migration automatically; every existing organization gets its own account, whose owner is its earliest active administrator.
- KK · Мәзірде жаңа «Аккаунт» → «Кеңістіктер» бөлімі пайда болды. Аккаунт иесі жаңа бос кеңістіктер жасайды (атауы мен түсі), атын және түсін өзгертеді, әкімшілерді шақырады және алады, кеңістіктерді мұрағаттайды, қайтарады және кез келгеніне кіреді. Жоғарыдағы ұйым белгісі де кеңістіктерді ауыстырады. Кеңістіктердің деректері араласпайды. «Жою» мұрағаттауды білдіреді: деректер қалады, кеңістікті қайтаруға болады, оған кіру жабылады. Иесі емес әкімші тек өз кеңістігін көреді. Шығарылым миграцияны автоматты түрде қолданады; әр ұйымға өз аккаунты беріледі, иесі ең ерте белсенді әкімші болады.
- ZH · 菜单新增“账号”→“空间”。账号所有者可以创建新的空白空间（名称和颜色），重命名和改色，邀请和移除管理员，归档和恢复空间，并进入任意空间。顶部的组织标签也能切换空间。各空间的数据互不相通。“删除”即归档：数据保留，可以恢复，但无法登录该空间。不是所有者的管理员只能看到自己的空间。发布时会自动应用迁移；每个现有组织都有自己的账号，其所有者是最早的在职管理员。

## PR 1312 · Fixed · Стабильные автоматические проверки помощника

- RU · В автоматических проверках помощник больше не запускает случайное конфетти при кликах, чтобы снимки экрана не отличались. Для людей ничего не меняется.
- EN · Automated checks no longer trigger the helper's random confetti on clicks, so screenshots stay identical. Nothing changes for people.
- KK · Автоматты тексерулерде көмекші басқанда кездейсоқ конфетти шығармайды, сондықтан скриншоттар бірдей болады. Адамдар үшін ештеңе өзгермейді.
- ZH · 自动化检查中，助手不再在点击时随机播放彩纸效果，截图因此保持一致。对用户没有任何变化。

## PR 1311 · Added · Appearance and AI: the look of the whole app, the AI helper and the helper with effects and sound

- RU · Два экрана переделаны, помощник добавлен. «Оформление» (Настройки): название в меню, значок или свой логотип, 8 цветов и свой цвет с проверкой контраста, тема по умолчанию, боковое меню тёмное, в цвет или светлое, плотность и размер шрифта, живой предпросмотр, стартовые страницы, выгрузка и загрузка вида текстом; после сохранения вид применяется ко всему приложению. «AI» (Настройки): имя, стиль, модель и языки помощника, что он умеет, источники знаний, кому доступен, лимиты, защита персональных данных, инструкция с шаблонами, согласие, пробный разговор и использование за 14 дней. Помощник теперь есть на каждом экране: 6 персонажей, подсказки, 8 эффектов при нажатии и 5 наборов звука; выбор хранится в профиле человека. Сегодня помощник отвечает «AI не подключён», пока администратор сервера не выберет поставщика AI. Исправлено: личные настройки (язык и помощник) не сохранялись из-за ошибки сервера. Перед выкладкой примените две миграции базы данных: `ai_helper_profile` и `user_ui_prefs`.
- EN · Two screens rebuilt, a helper added. «Appearance» (Settings): menu name, an icon or your own logo, 8 colours and a custom colour with a contrast check, the default theme, a dark, brand or light side menu, density and font size, a live preview, start pages, and export and import of the look as text; after saving the look applies to the whole app. «AI» (Settings): the helper's name, style, model and languages, what it can do, knowledge sources, who may use it, limits, personal data protection, an instruction with templates, consent, a trial chat and 14-day usage. The helper now stands on every screen: 6 characters, hints, 8 tap effects and 5 sound packs; the choice is kept in the person's profile. For now the helper answers «AI is not connected» until the server administrator chooses an AI provider. Fixed: personal settings (language and helper) were not saved because of a server error. Before deploying, apply two database migrations: `ai_helper_profile` and `user_ui_prefs`.
- KK · Екі экран қайта жасалды, көмекші қосылды. «Безендіру» (Баптаулар): мәзірдегі атау, белгіше немесе өз логотипі, 8 түс және контраст тексерілетін өз түсі, әдепкі тақырып, қою, түсті немесе ашық бүйір мәзірі, тығыздық пен қаріп өлшемі, тікелей алдын ала көру, бастапқы беттер, көріністі мәтін ретінде шығару және жүктеу; сақтағаннан кейін көрініс бүкіл қолданбаға қолданылады. «AI» (Баптаулар): көмекшінің аты, стилі, моделі және тілдері, не істей алатыны, білім көздері, кімге қолжетімді екені, лимиттер, жеке деректерді қорғау, үлгілері бар нұсқаулық, келісім, сынақ әңгіме және 14 күндегі пайдалану. Көмекші енді әр экранда тұрады: 6 кейіпкер, кеңестер, басқандағы 8 әсер және 5 дыбыс жиынтығы; таңдау адамның профилінде сақталады. Қазір сервер әкімшісі AI жеткізушісін таңдағанша көмекші «AI қосылмаған» деп жауап береді. Түзетілді: жеке баптаулар (тіл және көмекші) сервер қатесінен сақталмайтын еді. Жариялар алдында деректер қорының екі миграциясын қолданыңыз: `ai_helper_profile` және `user_ui_prefs`.
- ZH · 两个页面重做，新增助手。“外观”（设置）：菜单名称、图标或自己的徽标，8 种颜色以及带对比度检查的自定义颜色，默认主题，深色、品牌色或浅色侧边菜单，密度和字号，实时预览，起始页面，以及以文本导出和导入外观；保存后外观应用到整个应用。“AI”（设置）：助手的名称、风格、模型和语言，它能做什么，知识来源，谁可以使用，限额，个人数据保护，带模板的指令，同意，试聊以及 14 天的使用情况。助手现在出现在每个页面：6 个角色、提示、8 种点击效果和 5 套音效；选择保存在个人资料中。目前在服务器管理员选择 AI 提供方之前，助手会回答“AI 未连接”。已修复：个人设置（语言和助手）因服务器错误而无法保存。部署前请应用两个数据库迁移：`ai_helper_profile` 和 `user_ui_prefs`。

## PR 1309 · Added · Security: password policy, two-step sign-in and the audit log

- RU · Два экрана переделаны, один добавлен. «Политика паролей» (Настройки): длина 5–32, заглавные, строчные, цифры и спецсимволы, запрет частых паролей и имени с почтой, срок пароля, память о прошлых паролях, блокировка после неверных попыток, завершение неактивной сессии, роли с обязательным двухэтапным входом, кольцо надёжности и проверка примера пароля. «Безопасность»: блок «Вход» (двухэтапный вход, время сессии, разрешённые IP-адреса, показывать ли людям их сессии), «Журнал входов» всей организации, кнопка «Завершить все сессии». Двухэтапный вход работает с любым приложением-аутентификатором (QR, ключ, 8 резервных кодов); его включает человек в «Моём профиле» или требует организация для роли; администратор может сбросить его в списке людей. «Журнал аудита»: поиск, выбор человека и периода, выгрузка CSV, сокращённый IP и понятные названия всех действий. Администратору: перед выкладкой примените миграцию; список разрешённых адресов не сохранится, если закроет вам самим доступ.
- EN · Two screens rebuilt, one added. «Password policy» (Settings): length 5–32, uppercase, lowercase, digits and special characters, a ban on common passwords and on the name or email, password term, memory of old passwords, lock after wrong attempts, idle session logout, roles that must use two-step sign-in, a strength ring and a check of a sample password. «Security»: a «Sign-in» block (two-step sign-in, session time, allowed IP addresses, whether people see their sessions), the organization's «Sign-in journal» and an «End all sessions» button. Two-step sign-in works with any authenticator app (QR, key, 8 recovery codes); a person turns it on in «My profile» or the organization requires it for a role; an administrator can reset it in the people list. «Audit log»: search, choice of person and period, CSV export, a shortened IP and readable names for every action. For administrators: apply the migration before deploying; a list of allowed addresses is refused if it would lock you out.
- KK · Екі экран қайта жасалды, біреуі қосылды. «Құпиясөз саясаты» (Баптаулар): ұзындығы 5–32, бас және кіші әріптер, сандар мен арнайы таңбалар, кең таралған құпиясөздерге және аты мен поштаға тыйым, құпиясөз мерзімі, бұрынғы құпиясөздерді есте сақтау, қате әрекеттерден кейін бұғаттау, белсенді емес сессияны аяқтау, екі қадамды кіру міндетті рөлдер, сенімділік сақинасы және мысал құпиясөзді тексеру. «Қауіпсіздік»: «Кіру» блогы (екі қадамды кіру, сессия уақыты, рұқсат етілген IP мекенжайлары, адамдарға сессияларын көрсету), ұйымның «Кіру журналы» және «Барлық сессияны аяқтау» түймесі. Екі қадамды кіру кез келген аутентификатор қолданбасымен жұмыс істейді (QR, кілт, 8 резервтік код); оны адам «Менің профилімде» қосады немесе ұйым рөл үшін талап етеді; әкімші оны адамдар тізімінде тастай алады. «Аудит журналы»: іздеу, адам мен кезеңді таңдау, CSV жүктеу, қысқартылған IP және барлық әрекеттің түсінікті атаулары. Әкімшіге: орналастырар алдында миграцияны қолданыңыз; рұқсат етілген мекенжайлар тізімі сізге қолжетімділікті жауып тастаса, сақталмайды.
- ZH · 两个页面重做，一个新增。“密码策略”（设置）：长度 5–32，大写、小写、数字和特殊字符，禁止常见密码以及姓名和邮箱，密码有效期，记住旧密码，错误尝试后锁定，空闲会话退出，必须使用两步登录的角色，强度环和示例密码检查。“安全”：“登录”区块（两步登录、会话时长、允许的 IP 地址、是否让用户看到自己的会话）、组织的“登录日志”和“结束所有会话”按钮。两步登录支持任何验证器应用（二维码、密钥、8 个恢复码）；用户可在“我的资料”中开启，组织也可对某个角色强制要求；管理员可在人员列表中重置。“审计日志”：搜索、选择人员和时间段、导出 CSV、缩短的 IP 以及所有操作的易读名称。管理员注意：部署前先应用迁移；如果允许地址列表会把您自己锁在外面，则不会保存。

## PR 1308 · Changed · Workplaces: the required place, the photo on the spot and the out-of-zone tile

- RU · Доделки «Рабочих мест и карты». В «Правилах геопозиции» режим «Требовать место» теперь не даёт отправить проверку без места: телефон спрашивает место до отправки, при отказе проверку нельзя завершить, пока вы не разрешите геолокацию и не нажмёте «Завершить» ещё раз (или администратор не запишет место от вашего имени). Новый переключатель «Просить фото на месте»: проверку нельзя отправить, пока к ней не приложено хотя бы одно фото. На главной администратора в «Требует внимания» появилась строка «отметок сделано вне зоны рабочего места» (за 30 дней, открывает карту), а в «Отчётах» вкладка «На карте» с той же картой. Администратору: если раньше был включён режим «Запрашивать место», после обновления проверки без места отправить нельзя; для прежнего поведения выберите «Запоминать место, если телефон разрешит». Добавлена миграция базы (колонка настройки фото).
- EN · Finishing touches on «Workplaces and the map». In «Geolocation rules» the mode «Require the place» now stops a check from being sent without its place: the phone asks for the place before sending, and after a refusal the check cannot be completed until you allow the location and press «Complete» again (or an administrator records the place on your behalf). A new switch «Ask for a photo on the spot»: a check cannot be sent until at least one photo is attached to it. On the administrator's home page «Needs attention» has a new line «checks made outside the workplace zone» (last 30 days, opens the map), and «Reports» has a tab «On the map» with the same map. For administrators: if the mode «Ask for the place» was on, checks without a place can no longer be sent after the update; choose «Remember the place if the phone allows» to keep the old behaviour. A database migration was added (the photo setting column).
- KK · «Жұмыс орындары мен карта» бөлімінің толықтырулары. «Геолокация ережелерінде» «Орынды талап ету» режимі енді орынсыз тексеруді жіберуге жол бермейді: телефон жіберер алдында орынды сұрайды, бас тартқан жағдайда геолокацияға рұқсат беріп, «Аяқтау» түймесін қайта баспайынша (немесе әкімші орынды сіздің атыңыздан жазбайынша) тексеруді аяқтау мүмкін емес. Жаңа «Орнында фото сұрау» ауыстырғышы: тексеруге кемінде бір фото тіркелмейінше оны жіберу мүмкін емес. Әкімшінің басты бетіндегі «Назар аударуды қажет етеді» бөлімінде «жұмыс орны аймағынан тыс жасалған тексерулер» жолы пайда болды (30 күн, картаны ашады), ал «Есептерде» сол картасы бар «Картада» қойындысы қосылды. Әкімшілерге: бұрын «Орынды сұрау» режимі қосулы болса, жаңартудан кейін орынсыз тексеруді жіберу мүмкін емес; ескі әрекетті сақтау үшін «Телефон рұқсат етсе, орынды есте сақтау» таңдаңыз. Дерекқор миграциясы қосылды (фото параметрінің бағаны).
- ZH · 对“工作场所与地图”的补充。在“定位规则”中，“必须提供位置”模式现在会阻止没有位置的检查被提交：手机会在提交前请求位置，被拒绝后，在您允许定位并再次点击“完成”（或管理员代您记录位置）之前无法完成检查。新增开关“要求现场拍照”：检查至少附上一张照片后才能提交。管理员首页的“需要关注”新增一行“在工作地点范围之外完成的检查”（最近 30 天，点击打开地图），“报告”中新增“地图”标签页，显示同一张地图。给管理员：如果之前启用了“请求位置”模式，更新后没有位置的检查将无法提交；如要保留旧行为，请选择“手机允许时记录位置”。已新增数据库迁移（照片设置列）。

## PR 1307 · Added · Workplace QR codes and the check map

- RU · Два новых экрана. «QR рабочих мест» (новый раздел «Рабочие места», для администратора): карточки с кодом, подразделением и тем, что код открывает (чек-лист, курс или инструкция-лонгрид); кнопки «Новый QR», «Проверить скан» («Так увидит сотрудник»), «Изменить», «Удалить», «Лист для печати» (все коды одним листом, «Печать» и «Скопировать ссылки»), у места можно задать точку на карте или взять своё место. Сотрудник наводит камеру на код и попадает на страницу рабочего места: после входа одна кнопка запускает чек-лист или открывает курс и инструкцию. «Карта проверок» (Аналитика, только администратор): точки проверок на схеме, кольца допустимого расстояния вокруг рабочих мест, фильтры по состоянию («В зоне», «С замечаниями», «Вне зоны», «Без сравнения»), чек-листу и периоду 7/30/90 дней, четыре числа, подробности проверки (кто, когда, результат, расстояние, «Копировать место»), таблица CSV и «Правила геопозиции» (политика места и допустимое расстояние, по умолчанию 150 м). Открытие карты записывается в журнал аудита: координаты проверок чувствительные данные. Перед выкладкой примените миграцию «workplaces» (в папке migrations). Фото на месте как отдельное правило и запрет завершать проверку без места не добавлены: место по-прежнему запоминается без блокировки проверки.
- EN · Two new screens. «Workplace QR codes» (new «Workplaces» section, for the administrator): cards with the code, the department and what the code opens (a checklist, a course or an instruction longread); the buttons «New code», «Check the scan» («How the employee sees it»), «Edit», «Delete» and «Sheet for printing» (all codes on one sheet, «Print» and «Copy links»); a workplace can have a point on the map or take your current place. The employee points the camera at the code and lands on the page of the workplace: after signing in, one button starts the checklist or opens the course or the instruction. «Check map» (Analytics, administrator only): the places of the checks on a diagram, rings of the allowed distance around the workplaces, filters by state («In the zone», «With remarks», «Out of the zone», «Not compared»), by checklist and by period of 7/30/90 days, four numbers, the details of a check (who, when, result, distance, «Copy the place»), a CSV table and «Geolocation rules» (the place policy and the allowed distance, 150 m by default). Opening the map is written to the audit log: the coordinates of checks are sensitive. Apply the migration «workplaces» (in the migrations folder) before deploying. A photo at the place as a separate rule and a ban on finishing a check without a place were not added: the place is still remembered without blocking a check.
- KK · Екі жаңа экран. «Жұмыс орындарының QR кодтары» («Жұмыс орындары» жаңа бөлімі, әкімші үшін): код, бөлімше және код нені ашатыны (чек-парақ, курс немесе нұсқаулық-лонгрид) көрсетілген карточкалар; «Жаңа код», «Сканерлеуді тексеру» («Қызметкер мұны былай көреді»), «Өзгерту», «Жою», «Басып шығару парағы» (барлық кодтар бір парақта, «Басып шығару» және «Сілтемелерді көшіру») түймелері; жұмыс орнына картадағы нүктені беруге немесе өз орныңызды алуға болады. Қызметкер камераны кодқа бағыттап, жұмыс орнының бетіне түседі: кіргеннен кейін бір түйме чек-парақты бастайды немесе курс пен нұсқаулықты ашады. «Тексеру картасы» (Аналитика, тек әкімші): тексерулердің орындары сызбада, жұмыс орындарының айналасында рұқсат етілген қашықтық сақиналары, күй («Аймақта», «Ескертулермен», «Аймақтан тыс», «Салыстырусыз»), чек-парақ және 7/30/90 күн кезеңі бойынша сүзгілер, төрт сан, тексеру мәліметтері (кім, қашан, нәтиже, қашықтық, «Орынды көшіру»), CSV кестесі және «Геолокация ережелері» (орын саясаты мен рұқсат етілген қашықтық, әдепкі бойынша 150 м). Картаны ашу аудит журналына жазылады: тексерулердің координаттары сезімтал деректер. Орналастырар алдында «workplaces» миграциясын қолданыңыз. Орындағы фото жеке ереже ретінде және орынсыз тексеруді аяқтауға тыйым қосылмады: орын бұрынғыдай тексеруді бөгемей есте сақталады.
- ZH · 新增两个页面。“工作场所二维码”（新分区“工作场所”，管理员可用）：卡片显示二维码、部门以及二维码打开的内容（检查表、课程或操作说明长文）；按钮有“新建二维码”“检查扫码效果”（“员工看到的样子”）“修改”“删除”和“打印页”（所有二维码在同一页，可“打印”和“复制链接”）；工作场所可以设置地图上的位置，或使用您当前的位置。员工用相机对准二维码，进入该工作场所页面：登录后，一个按钮即可开始检查表或打开课程和操作说明。“检查地图”（分析，仅管理员）：检查地点示意图、工作场所周围的允许距离圆圈、按状态（“范围内”“有备注”“超出范围”“未比较”）、检查表和 7/30/90 天时间段筛选、四个数字、检查详情（谁、何时、结果、距离、“复制位置”）、CSV 表格以及“定位规则”（位置策略和允许距离，默认 150 米）。打开地图会记入审计日志：检查坐标属于敏感数据。部署前请先应用迁移 «workplaces»。未添加“现场拍照”这一单独规则，也未添加“没有位置就不能结束检查”的限制：位置仍会被记录，但不会阻止检查。

## PR 1306 · Added · Notifications and escalations

- RU · Два новых экрана. «Уведомления» (Главное): ваш список с вкладками «Все» и «Непрочитанные», кнопка «Прочитать все» и таблица «Каналы»: для почты, Telegram, WhatsApp, SMS и приложения отдельно включается «Назначение курса», «Приближается срок» и «Результат проверки»; выбор сохраняется для каждого человека. «Уведомления и эскалации» (Система, администратору): правила «если случилось это и никто не отреагировал через столько-то, сообщить тому-то так-то»: просрочено назначение, проверка не проведена вовремя, результат проверки ниже 60%, сертификат скоро истекает; получатели — руководитель, заместитель, администраторы или сам сотрудник; способ — в системе, письмом или в Telegram. Правила применяются каждые 10 минут и по кнопке «Проверить сейчас»; в журнале «Что было отправлено» видно, кому, что и чем всё закончилось; повторно одно и то же не отправляется, а канал, который человек выключил у себя, пропускается. WhatsApp и SMS пока только сохраняются в таблице: отправка ждёт подключения шлюзов. Администратору: перед выкладкой применить миграцию (три новые пустые таблицы); автоматическая проверка работает там, где включён `BACKGROUND_JOBS_RUN_WORKER=true`.
- EN · Two new screens. «Notifications» (Main): your list with the tabs «All» and «Unread», the «Mark all read» button and a «Channels» table: for email, Telegram, WhatsApp, SMS and the app you switch «Course assigned», «Deadline near» and «Result of a check» one by one; the choice is saved for each person. «Notifications and escalations» (System, for the administrator): rules «if this happened and nobody reacted within so long, tell this person this way»: an assignment is overdue, a check was not done in time, a check result is below 60%, a certificate is about to expire; recipients are the head of the department, the deputy, the administrators or the employee; the way is in the system, by e-mail or in Telegram. Rules run every 10 minutes and on «Check now»; the journal «What was sent» shows to whom, what and how it ended; the same thing is never sent twice, and a channel a person switched off for themselves is skipped. WhatsApp and SMS are only saved in the table for now: sending waits for the gateways. For the administrator: apply the migration before the release (three new empty tables); the automatic check runs where `BACKGROUND_JOBS_RUN_WORKER=true`.
- KK · Екі жаңа экран. «Хабарландырулар» (Басты): «Барлығы» және «Оқылмаған» қойындылары бар тізім, «Барлығын оқу» түймесі және «Арналар» кестесі: пошта, Telegram, WhatsApp, SMS және қосымша үшін «Курсты тағайындау», «Мерзім жақындап келеді» және «Тексеру нәтижесі» бөлек қосылады; таңдау әр адамға сақталады. «Хабарландырулар және эскалациялар» (Жүйе, әкімшіге): «бұл болса және осыншама уақытта ешкім әрекет етпесе, пәленшеге былай хабарла» ережелері: тағайындау мерзімі өтті, тексеру уақытында өткізілмеді, тексеру нәтижесі 60%-дан төмен, сертификат мерзімі аяқталуға жақын; алушылар — бөлім басшысы, орынбасар, әкімшілер немесе қызметкердің өзі; тәсіл — жүйеде, хатпен немесе Telegram арқылы. Ережелер әр 10 минут сайын және «Қазір тексеру» түймесімен қолданылады; «Не жіберілді» журналында кімге, не және немен аяқталғаны көрінеді; бір нәрсе екі рет жіберілмейді, ал адам өзі өшірген арна өткізіліп жіберіледі. WhatsApp және SMS әзірге кестеде ғана сақталады: жіберу шлюздер қосылуын күтеді. Әкімшіге: шығарар алдында миграцияны қолдану керек (үш жаңа бос кесте); автоматты тексеру `BACKGROUND_JOBS_RUN_WORKER=true` қосылған жерде жұмыс істейді.
- ZH · 新增两个页面。“通知”（主页）：您的通知列表，含“全部”和“未读”标签、“全部标为已读”按钮和“渠道”表：可分别为邮件、Telegram、WhatsApp、短信和应用内开启“课程已分配”“截止日期临近”“检查结果”；选择会为每个人单独保存。“通知与升级”（系统，管理员可用）：规则形如“发生此事且在一段时间内无人处理，就以某种方式通知某人”：任务逾期、检查未按时完成、检查结果低于 60%、证书即将到期；接收人可以是部门负责人、副手、管理员或员工本人；方式为系统内、邮件或 Telegram。规则每 10 分钟以及点击“立即检查”时执行；“已发送的内容”记录显示发给谁、内容是什么以及结果；同一件事不会重复发送，个人自己关闭的渠道会被跳过。WhatsApp 和短信目前只保存在表中：发送要等网关接入。管理员注意：发布前需应用迁移（三张新的空表）；自动检查在开启 `BACKGROUND_JOBS_RUN_WORKER=true` 的地方运行。

## PR 1302 · Added · Studio libraries: covers, cards and longread analytics

- RU · Лонгриды, тесты и чек-листы можно смотреть карточками или таблицей (переключатель над списком), у каждого есть «Обложка…» с цветом и значком. В «Лонгридах» появилась вкладка «Аналитика»: фильтры по периоду, лонгриду и сотруднику, карточки «Ключевые числа», «Где читатели останавливаются», «Просмотры по дням», рейтинг лонгридов и дочитывание по подразделениям; дашборды можно создавать, переименовывать, удалять, переставлять карточки, менять размер и скрывать. Комментарии и историю изменений видят администратор, менеджер и инструктор; тесты, ответы учеников и дерево подразделений теперь тоже учитывают «Доступ…» к объекту. Администратору: перед выкладкой применить две миграции (две новые пустые таблицы).
- EN · Longreads, tests and checklists can be shown as cards or as a table (the switch above the list), and each has a «Cover…» with a colour and an icon. «Longreads» got an «Analytics» tab: filters by period, longread and employee, the cards «Key numbers», «Where readers stop», «Views by day», the longread ranking and completion by department; dashboards can be created, renamed and deleted, and their cards moved, resized and hidden. Comments and change history are open to the administrator, manager and instructor; tests, learner answers and the department tree now also respect «Access…» to an object. For the administrator: apply the two migrations before the release (two new empty tables).
- KK · Лонгридтер, тесттер және чек-тізімдерді карточка немесе кесте түрінде көруге болады (тізім үстіндегі ауыстырғыш), әрқайсысында түсі мен белгісі бар «Мұқаба…» бар. «Лонгридтер» бөлімінде «Аналитика» қойындысы пайда болды: кезең, лонгрид және қызметкер бойынша сүзгілер, «Негізгі сандар», «Оқырмандар қай жерде тоқтайды», «Күндер бойынша қаралым» карточкалары, лонгридтер рейтингі және бөлімшелер бойынша оқып шығу; дашбордтарды жасауға, атын өзгертуге, жоюға, карточкаларды жылжытуға, өлшемін өзгертуге және жасыруға болады. Пікірлер мен өзгерістер тарихын әкімші, менеджер және нұсқаушы көреді; тесттер, оқушылардың жауаптары және бөлімшелер ағашы да енді нысанға «Қолжетімділік…» ескереді. Әкімшіге: шығарар алдында екі миграцияны қолдану керек (екі жаңа бос кесте).
- ZH · 长文、测验和检查表可以用卡片或表格显示（列表上方的切换按钮），每项都有可选颜色和图标的“封面…”。“长文”新增“分析”标签页：按时间段、长文和员工筛选，包含“关键数字”“读者在哪里停下”“每日浏览量”卡片、长文排行和各部门读完率；可以新建、重命名、删除仪表板，并移动、调整大小或隐藏卡片。评论和变更历史对管理员、经理和讲师开放；测验、学员答题和部门树现在也遵守对象的“访问权限…”。管理员注意：发布前需应用两个迁移（两张新的空表）。

## PR 1301 · Added · Access to an object, discussion and change history

- RU · У курса, лонгрида, чек-листа, теста и подразделения появилось меню «Доступ…», «Обсуждение» и (для администратора) «История изменений». В окне «Доступ к объекту» можно оставить «Всем с правом на раздел» или выбрать «Только выбранным»: для каждого человека задаётся «может открыть» или «может изменять». Тот, кого нет в списке, не видит объект ни в списке, ни по ссылке; тот, кто может только открыть, не может его менять. Администраторы видят всё. В «Обсуждении» команда пишет заметки под объектом, в «Истории изменений» видно, кто и что делал. В окне курса справа внизу добавлены кнопки «Доступ» и «Обсуждение». Пока доступ не сужен, всё работает как раньше. Подписи меню курса переведены на русский.
- EN · A course, longread, checklist, test and department now have «Access…», «Discussion» and (for administrators) «Change history» in their menu. In the window «Access to the object» you can keep «Everybody who may use the section» or choose «Only chosen people» and give each person «can open» or «can change». Somebody who is not on the list sees the object neither in the list nor by a link; somebody who can only open it cannot change it. Administrators see everything. In «Discussion» the team writes notes under the object, and «Change history» shows who did what. The course window has new buttons «Access» and «Discussion» at the bottom. Until the access is narrowed everything works as before. The labels of the course menu are translated into Russian.
- KK · Курстың, лонгридтің, чек-тізімнің, тесттің және бөлімшенің мәзірінде «Қолжетімділік…», «Талқылау» және (әкімші үшін) «Өзгерістер тарихы» пайда болды. «Нысанға қолжетімділік» терезесінде «Бөлімді пайдалана алатын барлығына» қалдыруға немесе «Тек таңдалғандарға» таңдауға болады: әр адамға «аша алады» немесе «өзгерте алады» беріледі. Тізімде жоқ адам нысанды тізімде де, сілтемеде де көрмейді; тек аша алатын адам оны өзгерте алмайды. Әкімшілер бәрін көреді. «Талқылауда» команда нысан астына жазба қалдырады, «Өзгерістер тарихында» кім не істегені көрінеді. Курс терезесінің төменгі жағында «Қолжетімділік» және «Талқылау» түймелері қосылды. Қолжетімділік тарылтылмайынша бәрі бұрынғыдай жұмыс істейді. Курс мәзірінің жазулары орыс тіліне аударылды.
- ZH · 课程、长文、检查表、测验和部门的菜单中新增了“访问权限…”“讨论”以及（管理员可见的）“变更历史”。在“对象的访问权限”窗口中，可以保持“所有有权使用该栏目的人”，也可以选择“仅限选定的人员”，并为每个人设置“可打开”或“可修改”。不在名单中的人既在列表中也无法通过链接看到该对象；只能打开的人不能修改它。管理员可以看到全部内容。在“讨论”中团队可在对象下留言，在“变更历史”中可以看到谁做了什么。课程窗口底部新增“访问权限”和“讨论”按钮。在未缩小访问范围之前，一切与以前相同。课程菜单的文字已译成俄语。

## PR 1300 · Changed · Shell and screens 27.1–27.13 look like the reference

- RU · Оболочка и экраны этапа 27.1–27.13 приведены к эталону. Сверху: кнопка меню, название страницы, организация, «Поиск по всему» (ищет страницы меню), уведомления, язык со значком, тема, настройки и карточка профиля с выходом. Слева: значок с шапкой выпускника, «Учебная платформа», стрелки групп, яркая рамка у текущего пункта, имя и роль внизу. Главная: значки в карточках цифр, шаги «Начало работы» с зелёными галочками, «Требует внимания» со значками. «Курсы» и «Задание»: вкладки «Курсы / Аналитика», «Задания / Аналитика», карточки цифр с фильтром по статусу, поиск, сортировка и переключатель «Карточки / Таблица»; папки плитками, цветные карточки курсов; задания таблицей со значками типов и выбором курса, статуса и типа (с количеством). «Пользователи»: аватары, роли метками, карточки «Всего / Активен / Приглашён / Заблокирован». «Назначения»: одна строка карточек статуса, аватары и цветные значки курсов. «Результаты»: столбики градиентом и «Нужна помощь» рядом. Вкладки по всему приложению стали «таблеткой». Поправлены подписи «Изменить» и «Удалить» (были на английском). Бюджет CSS поднят до 225 КиБ.
- EN · The shell and the screens of stage 27.1–27.13 now follow the reference. Top: the menu button, the page title, the organization, «Search everything» (finds menu pages), notifications, the language with an icon, the theme, settings and a profile card with sign-out. Left: the graduation-cap logo, «Learning platform», group arrows, a bright frame on the current item, name and role at the bottom. Home: icons in the number cards, «Getting started» steps with green ticks, «Needs attention» with icons. «Courses» and «Tasks»: the tabs «Courses / Analytics» and «Tasks / Analytics», number cards that filter by status, search, sorting and a «Cards / Table» switch; folders as tiles and coloured course cards; tasks as a table with type icons and a choice of course, status and type (with counts). «Users»: avatars, role labels, cards «Total / Active / Invited / Blocked». «Assignments»: one row of status cards, avatars and coloured course icons. «Results»: gradient bars with «Needs help» beside them. Tabs across the app became a pill strip. The «Edit» and «Delete» labels, which were in English, are fixed. The CSS budget is raised to 225 KiB.
- KK · 27.1–27.13 кезеңінің қабығы мен экрандары үлгіге сәйкестендірілді. Жоғарыда: мәзір батырмасы, бет атауы, ұйым, «Барлығынан іздеу» (мәзір беттерін табады), хабарландырулар, белгішесі бар тіл, тақырып, баптаулар және шығуы бар профиль карточкасы. Сол жақта: түлек қалпағы бар логотип, «Оқыту платформасы», топ көрсеткілері, ағымдағы тармақта жарық жиек, төменде аты мен рөлі. Басты бет: сан карточкаларында белгішелер, жасыл белгілері бар «Жұмысты бастау» қадамдары, белгішелері бар «Назар аударатындар». «Курстар» және «Тапсырма»: «Курстар / Аналитика», «Тапсырмалар / Аналитика» қойындылары, мәртебе бойынша сүзетін сан карточкалары, іздеу, сұрыптау және «Карточкалар / Кесте» ауыстырғышы; қалталар тақтайшамен, түсті курс карточкалары; тапсырмалар түр белгішелері бар кесте ретінде, курс, мәртебе және түр таңдауымен (санымен). «Пайдаланушылар»: аватарлар, рөл белгілері, «Барлығы / Белсенді / Шақырылған / Бұғатталған» карточкалары. «Тағайындаулар»: мәртебе карточкаларының бір қатары, аватарлар мен түсті курс белгішелері. «Нәтижелер»: градиентті бағандар және қасында «Көмек керек». Қосымшадағы қойындылар «таблетка» түріне өтті. Ағылшынша болған «Өзгерту» және «Жою» жазулары түзетілді. CSS бюджеті 225 КиБ-қа дейін көтерілді.
- ZH · 27.1–27.13 阶段的外壳和各页面对齐参考设计。顶部：菜单按钮、页面标题、组织、“全局搜索”（可查找菜单页面）、通知、带图标的语言、主题、设置，以及带退出的个人资料卡。左侧：毕业帽标志、“学习平台”、分组箭头、当前项的亮色边框、底部的姓名与角色。首页：数字卡片带图标，“开始使用”步骤带绿色对勾，“需要关注”带图标。“课程”和“任务”：“课程 / 分析”“任务 / 分析”标签，可按状态筛选的数字卡片，搜索、排序和“卡片 / 表格”切换；文件夹为磁贴，课程卡片带颜色；任务为带类型图标的表格，可选课程、状态和类型（含数量）。“用户”：头像、角色标签、“全部 / 活跃 / 已邀请 / 已锁定”卡片。“分配”：一排状态卡片，头像和彩色课程图标。“结果”：渐变柱状图，旁边是“需要帮助”。全应用标签改为胶囊样式。修正了仍为英文的“编辑”和“删除”文案。CSS 预算提高到 225 KiB。

## PR 1299 · Changed · Learning materials look like the reference

- RU · «Учебные материалы» приведены к эталону: левая панель и проект в одной карточке, название проекта крупно справа от значка загрузки и кнопки «Создать», под ним круглые значки участников, «+» и «⋯», строка поиска со значком, пустой проект с иконкой папки и кнопкой «Создать».
- EN · «Learning materials» now follow the reference: the left panel and the project in one card, the project name with the upload icon and the «Create» button, round member icons with «+» and «⋯» under it, a search field with an icon, and an empty project with a folder icon and a «Create» button.
- KK · «Оқу материалдары» үлгіге сәйкестендірілді: сол жақ панель мен жоба бір карточкада, жоба атауы жүктеу белгішесі және «Жасау» батырмасымен, астында қатысушылардың дөңгелек белгішелері, «+» және «⋯», белгішесі бар іздеу жолы, қалта белгішесі мен «Жасау» батырмасы бар бос жоба.
- ZH · “学习资料”页面对齐参考设计：左侧面板与项目位于同一卡片，项目名称旁为上传图标和“创建”按钮，其下是圆形成员图标、“+”和“⋯”，带图标的搜索栏，空项目显示文件夹图标和“创建”按钮。

## PR 1298 · Added · Learning material projects

- RU · Новый раздел «Учебные материалы» (Обучение): слева «Библиотека курсов», «Недавние», «Избранное», «Доступные мне», «Корзина» и список проектов с кнопкой «+». Проект создаётся пустым; в нём вы сами собираете папки (вложенные, с путём вверху), курсы, траектории, лонгриды, чек-листы, тесты, задания и ссылки. «Создать» курс, лонгрид, чек-лист или тест сразу делает черновик в библиотеке, «Добавить существующее» кладёт в проект ссылку на готовый объект. «Управление проектом»: участники с ролями «Редактор», «Назначающий», «Читатель», доступ для всей организации и удаление. Удалённая запись уходит в «Корзину» и возвращается на своё место. Администратору: перед обновлением применяется миграция с четырьмя пустыми таблицами.
- EN · A new section «Learning materials» (Learning): on the left «Course library», «Recent», «Favorites», «Available to me», «Trash» and the list of projects with a «+» button. A project is made empty; you fill it yourself with folders (nested, with a path on top), courses, learning paths, longreads, checklists, tests, tasks and links. «Create» a course, longread, checklist or test makes a draft in the library at once, «Add existing» puts a link to a ready object into the project. «Project management»: members with the roles Editor, Assigner and Reader, access for the whole organization and deleting. A deleted record goes to the «Trash» and comes back to its place. For the administrator: a migration with four empty tables is applied before the update.
- KK · Жаңа «Оқу материалдары» бөлімі (Оқыту): сол жақта «Курстар кітапханасы», «Соңғылар», «Таңдаулылар», «Маған қолжетімді», «Себет» және «+» батырмасы бар жобалар тізімі. Жоба бос жасалады; оны өзіңіз қалталармен (кірістірілген, жоғарыда жолымен), курстармен, траекториялармен, лонгридтермен, чек-парақтармен, тесттермен, тапсырмалармен және сілтемелермен толтырасыз. Курс, лонгрид, чек-парақ немесе тест «Жасау» кітапханада бірден нобай жасайды, «Бар нәрсені қосу» жобаға дайын объектіге сілтеме салады. «Жобаны басқару»: «Редактор», «Тағайындаушы», «Оқырман» рөлді қатысушылар, бүкіл ұйымға қолжетімділік және жою. Жойылған жазба «Себетке» түсіп, өз орнына қайтады. Әкімшіге: жаңартудан бұрын төрт бос кестесі бар миграция қолданылады.
- ZH · 新增“学习资料”栏目（学习）：左侧为“课程库”“最近”“收藏”“与我共享”“回收站”，以及带“+”按钮的项目列表。项目创建时为空，由您自己添加文件夹（可嵌套，顶部显示路径）、课程、学习路径、长文、检查表、测验、任务和链接。“创建”课程、长文、检查表或测验会立即在资料库中生成草稿，“添加现有内容”则把现成对象的链接放入项目。“项目管理”：成员角色为编辑者、分配者、读者，可设置全组织访问并删除项目。删除的记录进入“回收站”，可恢复到原位置。管理员须知：更新前需执行包含四个空表的迁移。

## PR 1297 · Added · Home page and unified dashboard

- RU · Главная страница администратора стала рабочей панелью: «Начало работы», четыре карточки (пользователи, курсы, завершение, сертификаты), график прохождения с «Своим периодом», «Требует внимания» с кнопкой «Напомнить всем ожидающим», воронка, подразделения, состояние системы с кнопкой «Проверить», ближайшие сроки, последняя активность и карта обучения. Новый пункт «Единый дашборд» в разделе «Главное»: главные цифры обучения и проверок, четыре CSV-файла для BI и переключатель «Доступ по API» с ключом только для чтения. Администратору: ключ показывается один раз, новый ключ отключает старый.
- EN · The administrator's home page is now a working panel: "Getting started", four cards (users, courses, completion, certificates), a progress chart with an own period, "Needs attention" with a "Remind everyone waiting" button, a funnel, departments, system state with a "Check" button, upcoming deadlines, recent activity and a learning map. A new "Unified dashboard" item in "Main": the main numbers of learning and checks, four CSV files for BI and an "Access by API" switch with a read-only key. For administrators: the key is shown once and a new key turns the old one off.
- KK · Әкімшінің басты беті жұмыс панеліне айналды: «Жұмысты бастау», төрт карточка (пайдаланушылар, курстар, аяқтау, сертификаттар), «Өз кезеңімен» оқу графигі, «Күтіп тұрғандардың бәріне еске салу» батырмасы бар «Назар аударуды қажет етеді», воронка, бөлімдер, «Тексеру» батырмасы бар жүйе күйі, жақын мерзімдер, соңғы әрекеттер және оқыту картасы. «Басты» бөлімінде жаңа «Бірыңғай дашборд» тармағы: оқыту мен тексерудің басты сандары, BI үшін төрт CSV файл және тек оқуға арналған кілті бар «API арқылы қолжетімділік» ауыстырғышы. Әкімшіге: кілт бір рет көрсетіледі, жаңа кілт ескісін өшіреді.
- ZH · 管理员首页现在是一个工作面板：「开始使用」、四张卡片（用户、课程、完成率、证书）、可选自定义时间段的进度图、带「提醒所有待办人员」按钮的「需要关注」、漏斗、部门、带「检查」按钮的系统状态、近期截止、最近活动和培训地图。「主要」中新增「统一仪表盘」：培训和检查的主要数据、四个 BI 用 CSV 文件以及带只读密钥的「通过 API 访问」开关。管理员注意：密钥只显示一次，新密钥会使旧密钥失效。

## PR 1296 · Added · Analytics and reports

- RU · Новые разделы «Аналитика» и «Отчёты» в меню администратора. В «Аналитике» — обученность, просрочки, завершения по дням, результаты, подразделения, курсы и лучшие сотрудники за выбранный период, в том числе «Свой период». В «Отчётах» — прогресс по срезам (сотрудники, подразделения, группы, курсы, тесты) с фильтрами и выбором колонок, 14 готовых отчётов, сохранённые виды, выгрузка в CSV и Excel, отправка по расписанию (ежедневно, по понедельникам или раз в месяц; выбранные люди получают уведомление со ссылкой на историю) и история сделанных файлов. Расписание работает, если на сервере включён фоновый обработчик.
- EN · New «Analytics» and «Reports» sections in the administrator menu. «Analytics» shows training completion, overdue work, completions per day, results, departments, courses and the best employees for a chosen period, including an own period. «Reports» has progress by slices (employees, departments, groups, courses, tests) with filters and column choice, 14 ready reports, saved views, CSV and Excel export, sending on a schedule (daily, every Monday or monthly; the chosen people get a notification with a link to the history) and the history of made files. Schedules run when the background worker is on.
- KK · Әкімші мәзірінде жаңа «Аналитика» және «Есептер» бөлімдері. «Аналитикада» таңдалған кезең бойынша, соның ішінде «Өз кезеңім» бойынша, оқытылғандық, мерзімі өткендер, күн сайынғы аяқтаулар, нәтижелер, бөлімдер, курстар және үздік қызметкерлер көрсетіледі. «Есептерде» сүзгілер мен бағандар таңдауы бар кесінділер бойынша прогресс (қызметкерлер, бөлімдер, топтар, курстар, тесттер), 14 дайын есеп, сақталған көріністер, CSV және Excel жүктеу, кесте бойынша жіберу (күн сайын, дүйсенбі сайын немесе айына бір рет; таңдалған адамдар тарихқа сілтемесі бар хабарлама алады) және жасалған файлдар тарихы бар. Кесте фондық өңдеуші қосулы болғанда жұмыс істейді.
- ZH · 管理员菜单新增“分析”和“报告”板块。“分析”按所选时间段（含自定义时间段）显示培训完成度、逾期、每日完成数、结果、部门、课程和优秀员工。“报告”提供按维度（员工、部门、小组、课程、测试）的进度，支持筛选和选择列，包含 14 个现成报告、已保存视图、CSV 和 Excel 导出、按计划发送（每天、每周一或每月；所选人员会收到带有历史记录链接的通知）以及已生成文件的历史。后台处理程序开启时计划才会运行。

## PR 1295 · Added · One screen for checking works

- RU · Новый экран «Проверка работ»: ответы на вопросы теста со свободным текстом и сданные чек-листы в одном списке. Вкладки «Ждут проверки» и «Проверено», поиск и фильтр по источнику. Оценку и комментарий к ответу теста можно поставить прямо в окне, ученик увидит её сразу. Экран есть у администратора и у инструктора. Ответ теста можно вернуть на доработку с комментарием: ученик получит уведомление и ответит заново.
- EN · A new "Review of works" screen: free-text test answers and submitted checklists in one list. Tabs "Waiting for review" and "Reviewed", search and a filter by source. A score and a comment for a test answer are given right in a window, and the learner sees them at once. The screen is available to administrators and instructors. A test answer can also be returned for rework with a comment: the learner gets a notification and answers again.
- KK · Жаңа «Жұмыстарды тексеру» экраны: еркін мәтінді тест жауаптары мен тапсырылған чек-парақтар бір тізімде. «Тексеруді күтеді» және «Тексерілген» беттері, іздеу және көз бойынша сүзгі. Тест жауабына баға мен пікірді терезеде қоюға болады, оқушы оны бірден көреді. Экран әкімшіге және нұсқаушыға қолжетімді. Тест жауабын пікірмен қайта өңдеуге қайтаруға болады: оқушыға хабарлама келеді, ол қайта жауап береді.
- ZH · 新增“作业审核”页面：自由文本测验答案和已提交的清单显示在同一个列表中。包含“等待审核”和“已审核”标签页、搜索和按来源筛选。测验答案的分数和评语可直接在窗口中给出，学员会立即看到。管理员和讲师均可使用。测验答案还可附评语退回修改：学员会收到通知并重新作答。
## PR 1294 · Added · Assignments and results screens like the reference

- RU · «Назначения»: плитки статусов, поиск и фильтры с сохранёнными видами, календарь сроков и вид «По курсам», источник назначения (вручную, правило, пересдача), перенос срока, напоминание, удаление и массовые действия, экспорт CSV. «Результаты»: вкладки «Обзор», «Попытки», «Курсы», «Сертификаты», блок «Нужна помощь» и окно «Выдать сертификат»; в таблице сертификатов видно, до какого дня он действует.
- EN · "Assignments": status tiles, search and filters with saved views, a due-date calendar and a "By course" view, the source of an assignment (manual, rule, repeat pass), moving a due date, reminders, deleting and bulk actions, CSV export. "Results": tabs Overview, Attempts, Courses and Certificates, a "Needs help" block and an "Issue certificate" window; the certificate table shows until which day a certificate is valid.
- KK · «Тағайындаулар»: мәртебе тақталары, іздеу және сақталған көріністері бар сүзгілер, мерзім күнтізбесі және «Курстар бойынша» көрінісі, тағайындау көзі (қолмен, ереже, қайта тапсыру), мерзімді ауыстыру, еске салу, жою және жаппай әрекеттер, CSV экспорты. «Нәтижелер»: «Шолу», «Талпыныстар», «Курстар», «Сертификаттар» беттері, «Көмек керек» блогы және «Сертификат беру» терезесі; сертификаттар кестесінде қай күнге дейін жарамды екені көрінеді.
- ZH · “分配”：状态卡片、搜索与带已保存视图的筛选、期限日历和“按课程”视图、分配来源（手动、规则、重考）、调整期限、提醒、删除和批量操作、CSV 导出。“结果”：概览、尝试、课程、证书标签页，“需要帮助”区块和“颁发证书”窗口；证书表显示有效期至哪一天。

## PR 1293 · Added · Automatic assignment of courses by rules

- RU · Новый экран «Автоназначение» в «Организационной структуре»: правило определяет, кому и когда назначить курсы (новому сотруднику, при переводе или в обоих случаях; подразделение с вложенными, должность, роль; срок в днях). Один курс одному человеку повторно не назначается, а после перевода правило может отменить непройденные курсы. Кнопка «Применить сейчас» проверяет всех сотрудников, журнал показывает последние запуски.
- EN · A new "Auto-assignment" screen in "Organizational structure": a rule decides who gets which courses and when (a new employee, on a transfer, or both; department with sub-departments, position, role; a term in days). A course is never assigned to the same person twice, and after a transfer the rule can cancel unfinished courses. "Apply now" checks everyone and the log shows the latest runs.
- KK · «Ұйымдық құрылымда» жаңа «Автотағайындау» экраны: ереже кімге және қашан курс тағайындалатынын анықтайды (жаңа қызметкер, ауыстыру немесе екеуі де; ішкі бөлімдері бар бөлім, лауазым, рөл; күнмен берілген мерзім). Бір курс бір адамға екі рет тағайындалмайды, ал ауыстырудан кейін ереже аяқталмаған курстарды тоқтата алады. «Қазір қолдану» барлық қызметкерді тексереді, журнал соңғы іске қосуларды көрсетеді.
- ZH · 在“组织结构”中新增“自动分配”页面：规则决定谁在何时获得哪些课程（新员工、调动或两者；含下级的部门、职位、角色；以天计的期限）。同一课程不会重复分配给同一个人，调动后规则可取消未完成的课程。“立即应用”会检查所有人，日志显示最近的运行。

## PR 1292 · Added · Dynamic groups, saved structure snapshots and competencies

- RU · Группу можно собирать автоматически по правилу (подразделение с вложенными, должность, роль, срок с приёма): люди входят и выходят сами, число подходящих видно сразу. На вкладке «Импорт и история» можно сохранить дерево подразделений и потом увидеть, что добавили, переименовали, переместили или удалили. Новая вкладка «Компетенции»: компетенции с курсами, требуемый уровень по должностям и список пробелов с кнопкой «Назначить курсы». У подразделения есть адрес, часовой пояс и язык, а динамические группы пересчитываются сами при переводе сотрудника.
- EN · A group can collect its people automatically by a rule (department with sub-departments, position, role, time since joining): people join and leave by themselves and the number who fit is shown at once. On the "Import & history" tab the department tree can be saved and later compared to see what was added, renamed, moved or removed. A new "Competencies" tab: competencies with their courses, the required level per position, and a list of gaps with an "Assign courses" button. A department has an address, time zone and language, and dynamic groups recompute by themselves when an employee is transferred.
- KK · Топты ереже бойынша автоматты түрде жинауға болады (ішкі бөлімдерімен бөлім, лауазым, рөл, қабылданғаннан бергі уақыт): адамдар өздігінен кіреді және шығады, сәйкес келетіндер саны бірден көрінеді. «Импорт және тарих» қойындысында бөлімдер ағашын сақтап, кейін не қосылғанын, атауы өзгергенін, жылжытылғанын немесе жойылғанын көруге болады. Жаңа «Құзыреттер» қойындысы: курстары бар құзыреттер, лауазымдар бойынша қажетті деңгей және «Курстарды тағайындау» батырмасы бар олқылықтар тізімі. Бөлімнің мекенжайы, уақыт белдеуі және тілі бар, ал қызметкер ауыстырылғанда динамикалық топтар өздігінен қайта есептеледі.
- ZH · 小组可以按规则自动收集人员（部门及其下级、职位、角色、入职时间）：人员自动加入和退出，符合人数即时显示。在“导入与历史”标签页可以保存部门树，之后查看新增、重命名、移动或删除了什么。新增“能力”标签页：带课程的能力、各职位要求的等级，以及带“分配课程”按钮的差距列表。部门有地址、时区和语言，员工调动时动态小组会自动重新计算。

## PR 1291 · Added · View-only look at a colleague's screens for administrators

- RU · Администратор может посмотреть программу глазами сотрудника: в списке пользователей действие «Посмотреть как этот сотрудник» (или пункт в «Сменить аккаунт»). Видно меню, курсы и данные этого человека, но менять ничего нельзя; вверху полоса «Только чтение» с кнопкой «Выйти из просмотра». Просмотр длится до 30 минут, начало и конец записываются в журнал аудита.
- EN · An administrator can look at the app through a colleague's eyes: the "View as this person" action in the users list (or an item in "Switch account"). The menu, courses and data of that person are shown, but nothing can be changed; a "Read only" strip with an "Exit view" button stays on top. The view lasts up to 30 minutes, and its start and end are written to the audit log.
- KK · Әкімші бағдарламаны қызметкердің көзімен көре алады: пайдаланушылар тізімінде «Осы қызметкер ретінде қарау» әрекеті (немесе «Аккаунтты ауыстыру» ішіндегі тармақ). Осы адамның мәзірі, курстары мен деректері көрсетіледі, бірақ ештеңені өзгертуге болмайды; жоғарыда «Тек оқу» жолағы мен «Көру режимінен шығу» түймесі тұрады. Көру 30 минутқа дейін созылады, басталуы мен аяқталуы аудит журналына жазылады.
- ZH · 管理员可以用同事的视角查看应用：在用户列表中选择“以此人身份查看”（或“切换账号”中的菜单项）。会显示该人的菜单、课程和数据，但无法修改任何内容；顶部有“只读”提示条和“退出查看”按钮。查看最长 30 分钟，开始和结束都会记录到审计日志。

## PR 1290 · Added · 30-day certificate notice, people list filter chips and saved views

- RU · За 30 дней до конца срока сертификата сотрудник получает уведомление в приложении и письмо (если почта настроена), по одному разу. В списке пользователей фильтры стали чипами («Добавить фильтр»: роль, статус, поле), а набор фильтров можно сохранить как вид и открыть снова. На странице «Команда» у руководителя появилась кнопка «Напомнить просроченным».
- EN · Thirty days before a certificate ends, the employee gets an in-app notice and an e-mail (if mail is set up), once. In the people list the filters are now chips ("Add filter": role, status, field), and a set of filters can be saved as a view and opened again. A manager's Team page has a "Remind those who are overdue" button.
- KK · Сертификаттың мерзімі аяқталуына 30 күн қалғанда қызметкер қолданбада хабарлама мен хат (пошта бапталса) алады, бір реттен. Пайдаланушылар тізімінде сүзгілер чип болды («Сүзгі қосу»: рөл, күй, өріс), сүзгілер жиынын көрініс ретінде сақтап, қайта ашуға болады. Басшының «Команда» бетінде «Мерзімі өткендерге еске салу» түймесі пайда болды.
- ZH · 证书到期前 30 天，员工会收到应用内通知和邮件（已配置邮件时），每张证书仅一次。用户列表的筛选改为标签（“添加筛选”：角色、状态、字段），一组筛选可保存为视图并再次打开。主管的“团队”页新增“提醒逾期人员”按钮。

## PR 1289 · Added · Course prerequisites, certificate validity and the Certificates screen

- RU · У курса можно задать предпосылки (какие курсы пройти раньше), строгий порядок уроков и срок действия сертификата. Пока предпосылки не пройдены, курс закрыт для учащегося, и сервер не принимает прогресс. Просроченные сертификаты получают статус «Истёк», учащемуся автоматически назначается пересдача; новый экран «Сертификаты» показывает сроки.
- EN · A course can now have prerequisites (courses to pass first), a strict lesson order and a certificate validity period. While prerequisites are not passed the course is closed for the learner and the server refuses progress. Lapsed certificates become "Expired" and a re-take is assigned automatically; the new Certificates screen shows the terms.
- KK · Курсқа алдын ала өтетін курстарды, сабақтардың қатаң ретін және сертификаттың жарамдылық мерзімін қоюға болады. Алдын ала курстар өтілмегенше курс оқушыға жабық, сервер прогресті қабылдамайды. Мерзімі өткен сертификаттар «Мерзімі өтті» күйін алады, қайта тапсыру өздігінен тағайындалады; жаңа «Сертификаттар» экраны мерзімдерді көрсетеді.
- ZH · 课程现在可以设置先修课程、严格的课时顺序和证书有效期。先修课程未通过时，课程对学员关闭，服务器拒绝记录进度。过期证书变为“已过期”，并自动指派重修；新的“证书”页面显示有效期。

## PR 1288 · Added · Course cover, modules and quick view

- RU · У курса появились обложка (цвет и значок) и модули: уроки можно сгруппировать по названию модуля. В редакторе курса есть блок «Готовность к публикации», а в списке курсов кнопка «Быстрый просмотр» открывает панель справа с обложкой, готовностью и уроками по модулям.
- EN · Courses now have a cover (colour and icon) and modules: lessons can be grouped by module name. The course editor shows a "Ready to publish" list, and the course list has a "Quick view" button that opens a side panel with the cover, readiness and lessons by module.
- KK · Курстарда мұқаба (түс және белгіше) және модульдер пайда болды: сабақтарды модуль атауы бойынша топтауға болады. Курс редакторында «Жариялауға дайындық» тізімі бар, ал курстар тізімінде «Жылдам қарау» түймесі мұқаба, дайындық және модульдер бойынша сабақтары бар бүйір панелін ашады.
- ZH · 课程现在有封面（颜色和图标）和模块：课程可按模块名称分组。课程编辑器显示“发布准备”清单，课程列表中的“快速查看”按钮会打开侧边栏，显示封面、准备情况和按模块分组的课程。
## PR 1287 · Changed · Folders are part of the list in every section

- RU · В курсах, заданиях, материалах, лонгридах и тестах папки показываются только внутри списка, вместе с элементами: отдельного блока «дерева папок» над списком больше нет. Открывать папку можно строкой, путь вверх идёт по «хлебным крошкам», элемент можно перетащить на строку папки или на любой пункт пути.
- EN · In courses, assignments, materials, longreads and tests, folders now appear only inside the list together with the items: the separate folder tree block above the list is gone. Open a folder from its row, go up with the path, and drag an item onto a folder row or any step of the path.
- KK · Курстарда, тапсырмаларда, материалдарда, лонгридтерде және тесттерде папкалар енді тек тізімнің ішінде элементтермен бірге көрінеді: тізім үстіндегі бөлек папка ағашы жоқ. Папканы жолынан ашуға, жол бойымен жоғары шығуға, элементті папка жолына немесе жол қадамына сүйрей салуға болады.
- ZH · 课程、任务、资料、长文和测试中，文件夹现在只与条目一起显示在列表内，列表上方独立的文件夹树已移除。可从文件夹行打开，通过路径返回上级，也可把条目拖到文件夹行或路径中的任意一级。

## PR 1284 · Changed · Sidebar sections and the role name Instructor

- RU · Меню администратора разбито на сворачиваемые разделы: Главное, Обучение, Люди, Организация, Доступ и безопасность, Система. Раздел с текущей страницей открыт, выбор запоминается. Роль «Преподаватель» теперь называется «Инструктор».
- EN · The administrator menu is split into collapsible sections: Main, Learning, People, Organization, Access and security, System. The section with the current page is open and the choice is remembered. English texts are unchanged, nothing is required from administrators.
- KK · Әкімші мәзірі жиналатын бөлімдерге бөлінді: Басты, Оқыту, Адамдар, Ұйым, Қолжетімділік және қауіпсіздік, Жүйе. Ағымдағы бет бар бөлім ашық, таңдау есте сақталады.
- ZH · 管理员菜单分为可折叠的分区：主页、学习、人员、组织、访问与安全、系统。当前页面所在分区默认展开，选择会被记住。俄语中的角色“Преподаватель”改名为“Инструктор”。

## PR 1283 · Added · Demo dataset, language, theme and effect checks for the admin reference

- RU · Добавлены демо-данные, повторяющие эталон администратора (отдельная организация, загружается только командой с подтверждением), реестр сценариев и проверки четырёх языков, четырёх тем и эффектов. Приложение для пользователей не меняется.
- EN · A demo dataset that repeats the administrator reference (a separate organization, loaded only by a command with confirmation), a scenario registry and checks of four languages, four themes and effects are added. The app is not changed for users.
- KK · Әкімші эталонын қайталайтын демо-деректер (бөлек ұйым, тек растауы бар команда арқылы жүктеледі), сценарийлер тізілімі және төрт тілді, төрт тақырыпты және эффектілерді тексеру қосылды. Пайдаланушыларға арналған қолданба өзгермейді.
- ZH · 新增重复管理员参考界面的演示数据（独立组织，仅通过需确认的命令加载）、场景登记表，以及四种语言、四种主题和效果的检查。面向用户的应用不变。

## PR 1282 · Added · Specification pack for rebuilding the admin app from the reference

- RU · Добавлены документы для пошаговой пересборки интерфейса администратора: модель данных, права, события, пространства, сценарии и порядок работ. Приложение не меняется, пользователям делать ничего не нужно.
- EN · Documents for rebuilding the administrator interface step by step are added: data model, permissions, events, spaces, scenarios and the order of work. The app does not change, nothing is required from users.
- KK · Әкімші интерфейсін кезең-кезеңімен қайта құруға арналған құжаттар қосылды: деректер моделі, құқықтар, оқиғалар, кеңістіктер, сценарийлер және жұмыс тәртібі. Қолданба өзгермейді, пайдаланушыларға ештеңе істеудің қажеті жоқ.
- ZH · 新增用于逐步重建管理员界面的文档：数据模型、权限、事件、空间、场景和工作顺序。应用不变，用户无需任何操作。

## PR 1281 · Added · Reference snapshots and checks of the «Управление обучением» mockup

- RU · Добавлен единый эталон интерфейса администратора: снимки всех экранов и окон (светлая и тёмная тема, три размера, блоки по отдельности), список экранов, описание эффектов помощника и автоматическая сверка. Приложение не меняется, пользователям делать ничего не нужно.
- EN · A single reference for the administrator interface is added: snapshots of every screen and dialog (light and dark theme, three sizes, blocks separately), a screen list, a description of the helper effects and an automatic check. The app does not change, nothing is required from users.
- KK · Әкімші интерфейсінің бірыңғай эталоны қосылды: барлық экрандар мен терезелердің суреттері (ашық және қараңғы тақырып, үш өлшем, блоктар бөлек), экрандар тізімі, көмекші эффектілерінің сипаттамасы және автоматты тексеру. Қолданба өзгермейді, пайдаланушыларға ештеңе істеудің қажеті жоқ.
- ZH · 新增管理员界面的统一参考：所有页面和对话框的截图（浅色和深色主题、三种尺寸、各区块单独截图）、页面清单、助手效果说明和自动核对。应用不变，用户无需任何操作。

## PR 1280 · Changed · Old mockup references moved to an archive, one index of references

- RU · Старые эталоны экранов («Редактор тестов ЛМС» и «Редактор лонгридов ЛМС») перенесены в архив, их проверки не запускаются. Добавлен указатель `apps/e2e/mockup-reference/INDEX.md`: актуален только эталон «Управление обучением». Работа приложения не меняется, пользователям делать ничего не нужно.
- EN · The old screen references («Редактор тестов ЛМС» and «Редактор лонгридов ЛМС») are moved to an archive and their checks are not run. An index `apps/e2e/mockup-reference/INDEX.md` is added: only the «Управление обучением» reference is current. The app does not change, nothing is required from users.
- KK · Экрандардың ескі эталондары («Редактор тестов ЛМС» және «Редактор лонгридов ЛМС») мұрағатқа көшірілді, олардың тексерулері іске қосылмайды. `apps/e2e/mockup-reference/INDEX.md` көрсеткіші қосылды: тек «Управление обучением» эталоны өзекті. Қолданба өзгермейді, пайдаланушыларға ештеңе істеудің қажеті жоқ.
- ZH · 旧的界面参考原型（«Редактор тестов ЛМС»和«Редактор лонгридов ЛМС»）已移入归档，其检查不再运行。新增索引 `apps/e2e/mockup-reference/INDEX.md`：只有“Управление обучением”是当前参考原型。应用不变，用户无需任何操作。

## PR 1279 · Added · Plan of the single mockup reference for the admin app

- RU · Добавлен план этапа 26 (PR 643–646): один актуальный эталон «Управление обучением», старые эталоны уходят в архив, затем снимки экранов, спецификация данных и прав, сценарии и сверка в CI. Код приложения не меняется, пользователям делать ничего не нужно.
- EN · Added the plan of stage 26 (PR 643–646): one current «Управление обучением» mockup reference, old references move to an archive, then screen snapshots, a data and rights specification, scenarios and a CI comparison. The app code does not change, nothing is required from users.
- KK · 26-кезеңнің жоспары қосылды (PR 643–646): «Управление обучением» бір өзекті эталоны, ескі эталондар мұрағатқа көшеді, содан кейін экран суреттері, деректер мен құқықтар сипаттамасы, сценарийлер және CI-да салыстыру. Қолданба коды өзгермейді, пайдаланушыларға ештеңе істеудің қажеті жоқ.
- ZH · 新增第 26 阶段计划（PR 643–646）：统一的“Управление обучением”参考原型，旧参考原型移入归档，随后是屏幕截图、数据与权限规范、场景以及 CI 比对。应用代码不变，用户无需任何操作。

## PR 1271 · Fixed · Longread photos and videos with Russian file names upload

- RU · Фото и видео с русскими (и любыми не латинскими) именами файлов, например «Снимок экрана.png», больше не отклоняются при загрузке в лонгрид: раньше сервер читал имя не в той кодировке и отвечал ошибкой 400. Администратору: после выкладки загрузить в лонгрид фото «Снимок экрана.png» и видео с русским именем.
- EN · Photos and videos with Russian (or any non-Latin) file names, for example «Снимок экрана.png», are no longer refused when uploaded into a longread: the server used to read the name in the wrong encoding and answered 400. For an administrator: after the deploy, upload a photo named «Снимок экрана.png» and a video with a Russian name into a longread.
- KK · Орысша (және кез келген латын емес) файл аттары бар фото мен бейне, мысалы «Снимок экрана.png», лонгридке жүктегенде енді қабылданбай қалмайды: сервер атауды дұрыс емес кодтауда оқып, 400 қатесін қайтаратын. Әкімшіге: жаңартудан кейін лонгридке «Снимок экрана.png» фотосын және орысша атаулы бейнені жүктеп көріңіз.
- ZH · 俄文（或任何非拉丁文）文件名的照片和视频，例如“Снимок экрана.png”，上传到长文时不再被拒绝：服务器之前以错误的编码读取文件名并返回 400。管理员请注意：部署后向长文上传名为“Снимок экрана.png”的照片和俄文名称的视频。

## PR 1270 · Added · Longread acceptance on a real stack and dialogs in the mockup frame

- RU · Лонгрид проверяется от создания до аналитики на настоящих базе и хранилище: фото, видео больше 8 МБ, упражнение, условие «Продолжить», назначение, прохождение сотрудником. Окна «Совместная работа» и «Обмен лонгридом» получили рамку макета: заголовок, отступы, пояснение и кнопку «Закрыть». Администратору: после выкладки загрузить фото и видео в лонгрид и убедиться, что оба показываются.
- EN · A longread is now checked from creation to analytics on a real database and storage: a photo, a video over 8 MB, an exercise, the «Continue» condition, assigning and an employee reading it. The «Collaboration» and «Share longread» windows have the frame of the mockup: title, padding, a hint and a «Close» button. For an administrator: after the deploy, upload a photo and a video into a longread and make sure both show.
- KK · Лонгрид құру мен талдаудан бастап нақты дерекқор мен сақтауышта тексеріледі: фото, 8 МБ-тан үлкен бейне, жаттығу, «Жалғастыру» шарты, тағайындау және қызметкердің оқуы. «Бірлесіп жұмыс» және «Лонгридпен бөлісу» терезелері макет жақтауына келтірілді: тақырып, шегіністер, түсініктеме және «Жабу» түймесі. Әкімшіге: жаңартудан кейін лонгридке фото мен бейне жүктеп, екеуі де көрінетінін тексеріңіз.
- ZH · 长文现在会在真实的数据库和存储上从创建一直检查到分析：照片、超过 8 MB 的视频、练习、“继续”条件、分配以及员工阅读。“协作”和“共享长文”窗口采用了原型的框架：标题、边距、说明和“关闭”按钮。管理员请注意：部署后向长文上传照片和视频，确认两者都能显示。

## PR 1269 · Fixed · Longread photos, characters, block gallery and own colours

- RU · Фото в лонгриде загружаются и с неверным расширением (WebP под именем .jpg, AVIF, BMP): имя и тип берутся по содержимому. Загруженный файл можно удалить, в том числе зависший. Персонажи перерисованы (волосы, одежда, руки, обувь), галерея блоков стала окном с плитками и иконками, как в макете. У лонгрида появились свои цвета: фон страницы, текст и заголовки (в светлой теме, с проверкой контраста).
- EN · Longread photos upload even with a wrong extension (a WebP named .jpg, AVIF, BMP): the name and type follow the content. An uploaded file can be deleted, also one stuck in the check. The characters are redrawn (hair, clothes, hands, shoes) and the block gallery is a dialog with tiles and icons as in the mockup. A longread has its own colours: page background, text and headings (light theme, contrast checked).
- KK · Лонгридтегі фото кеңейтімі қате болса да жүктеледі (.jpg деп аталған WebP, AVIF, BMP): аты мен түрі мазмұнға қарай алынады. Жүктелген файлды, соның ішінде тексеруде қатып қалғанын да жоюға болады. Кейіпкерлер қайта сызылды, блоктар галереясы макеттегідей плиткалары мен белгішелері бар терезе болды. Лонгридтің өз түстері бар: бет фоны, мәтін және тақырыптар (ашық тақырыпта, контраст тексеріледі).
- ZH · 长文中的照片即使扩展名不对（命名为 .jpg 的 WebP、AVIF、BMP）也能上传：名称和类型按内容确定。已上传的文件可以删除，包括卡在检查中的文件。角色已重绘（头发、衣服、手、鞋），区块库改为带图标方块的对话框，与原型一致。长文有了自己的颜色：页面背景、文字和标题（浅色主题，检查对比度）。

## PR 1268 · Changed · Own look of a longread

- RU · У лонгрида теперь своё оформление: цвета и шрифты не зависят от «Оформления» всего ЛМС. Если автор не выбрал цвет, лонгрид использует собственный индиго, от него считаются кнопки, полоса прогресса, метки и баннер главы. В панели «Оформление» лонгрида появились шесть готовых тем: Индиго, Синяя, Зелёная, Тёплая, Ягодная и Строгая.
- EN · A longread now has its own look: its colours and fonts no longer depend on the appearance of the whole LMS. When the author has not chosen a colour, the longread uses its own indigo, and buttons, the progress bar, marks and the chapter banner follow it. The longread Appearance panel has six ready-made themes: Indigo, Blue, Green, Warm, Berry and Strict.
- KK · Лонгридтің енді өз безендіруі бар: түстері мен қаріптері бүкіл ЛМС «Рәсімдеуіне» тәуелді емес. Автор түс таңдамаса, лонгрид өз индигосын қолданады, түймелер, прогресс жолағы, белгілер және тарау баннері соған сәйкес болады. Лонгридтің «Рәсімдеу» панелінде алты дайын тақырып бар: Индиго, Көк, Жасыл, Жылы, Жидек және Қатаң.
- ZH · 长文阅读现在有自己的样式：颜色和字体不再受整个 LMS 外观影响。作者未选择颜色时，长文阅读使用自己的靛蓝色，按钮、进度条、标记和章节横幅都随之变化。长文阅读的“外观”面板新增六个现成主题：靛蓝、蓝色、绿色、暖色、莓红和严谨。

## PR 641 · Changed · Longread analytics and organization setting

- RU · Аналитика лонгрида стала как в макете: показатели в один ряд, главы и упражнения рядом, столбики «Где задерживаются», «Что открывают» и «Где бросают», отзывы читателей с ответом в строке, список «Кто читает» с поиском по имени, фильтром по статусу и страницами. Администратор может нажать «Заставить пройти заново» прямо на странице. Настройка «Лонгриды включены для организации» получила подсказку и плашку состояния и показывает, задана ли тема по умолчанию.
- EN · Longread analytics now follows the mockup: the numbers in one row, chapters and exercises side by side, bars for Where readers spend time, What readers open and Where readers stop, reader feedback with an inline reply, and a Who is reading list with name search, a status filter and pages. An administrator can press Make them read it again right on the page. The Longreads are enabled for this organization setting has a hint and a state note and shows whether a default theme is set.
- KK · Лонгрид аналитикасы макеттегідей болды: көрсеткіштер бір қатарда, тараулар мен жаттығулар қатар, «Қай жерде кідіреді», «Нені ашады» және «Қай жерде тоқтайды» бағаналары, жолда жауап беруге болатын оқырман пікірлері, аты бойынша іздеуі, мәртебе сүзгісі және беттері бар «Кім оқиды» тізімі. Әкімші бетте-ақ «Қайта оқуға мәжбүрлеу» түймесін баса алады. «Лонгридтер ұйым үшін қосылған» параметрінде түсіндірме мен күй жолағы бар, әдепкі тақырып орнатылғаны көрсетіледі.
- ZH · 长文阅读分析已按原型调整：指标排成一行，章节与练习并排，“读者在哪里停留”“读者打开的内容”“读者在哪里离开”以条形图显示，读者反馈可直接回复，“谁在阅读”列表支持按姓名搜索、按状态筛选和分页。管理员可直接在页面上点击“要求重新阅读”。“为本组织启用长文阅读”设置增加了说明和状态提示，并显示是否已设置默认主题。

## PR 640 · Changed · Longread preview and employee reading

- RU · Чтение лонгрида у сотрудника и предпросмотр стали как в макете: у главы цветной баннер «Глава N из M», слева карточка «Прогресс» и «Оглавление» с метками «Текущая», «Доступна», «Закрыта», «Пройдена», рядом с названием видна версия, а внизу главы «← Предыдущая» и «Следующая →». «Настройки чтения» стали кнопкой над страницей. В предпросмотре переключатели «Компьютер / Планшет / Телефон» и «Светлая / Тёмная тема» подписаны словами, кнопка «← В редактор» заметна, плашка «Результаты не сохраняются» оформлена как заметка. В предпросмотре появился флажок «Проверять условия»: он показывает, что увидит читатель в начале (закрытые главы и «Продолжить» с причинами), ничего не сохраняя; главы можно проходить по очереди: ответить на задания, нажать «Продолжить» и «Завершить главу», а закрытие окна всё забывает. Кнопки «Мои отметки» и «Прослушать главу» стоят рядом с «Настройками чтения».
- EN · Employee reading and the preview of a longread now follow the mockup: each chapter has a coloured Chapter N of M banner, the left card shows Progress and Contents with the labels Current, Available, Locked and Completed, the version is next to the title, and the chapter ends with Previous and Next. Reading settings are a button above the page. In the preview the Desktop / Tablet / Phone and Light / Dark theme switches carry words, the ← Back to editor button is easy to see, and the note that results are not saved looks like a note. The preview has a Check the conditions box that shows what a reader sees at the start (closed chapters and Continue with reasons) without saving anything; chapters can be walked through one by one by answering tasks and pressing Continue and Finish chapter, and closing the window forgets it all. My marks and Listen to the chapter sit next to Reading settings.
- KK · Қызметкердің лонгридті оқуы мен алдын ала қарау макеттегідей болды: әр тарауда түсті «N/M тарау» баннері, сол жақта «Прогресс» және «Мазмұны» карточкасы «Ағымдағы», «Қолжетімді», «Жабық», «Өтілді» белгілерімен, атаудың қасында нұсқа көрінеді, ал тарау соңында «Алдыңғы» және «Келесі» бар. «Оқу параметрлері» беттің үстіндегі түйме болды. Алдын ала қарауда «Компьютер / Планшет / Телефон» және «Ашық / Қараңғы тақырып» ауыстырғыштары сөзбен жазылған, «← Редакторға» түймесі айқын көрінеді, нәтижелер сақталмайтыны туралы ескерту жазба түрінде жасалған. Алдын ала қарауда «Шарттарды тексеру» белгісі пайда болды: ол оқырман бастапқыда көретінді (жабық тараулар мен себептері бар «Жалғастыру») ештеңе сақтамай көрсетеді; тарауларды ретімен өтуге болады: тапсырмаларға жауап беру, «Жалғастыру» және «Тарауды аяқтау» түймелерін басу, ал терезені жапқанда бәрі ұмытылады. «Менің белгілерім» және «Тарауды тыңдау» түймелері «Оқу параметрлері» жанында тұр.
- ZH · 员工阅读长文和预览已按原型调整：每章有彩色的“第 N 章，共 M 章”横幅，左侧卡片显示“进度”和带有“当前”“可用”“已锁定”“已完成”标记的“目录”，标题旁显示版本，章节末尾有“上一章”和“下一章”。“阅读设置”成为页面上方的按钮。预览中“电脑 / 平板 / 手机”和“浅色 / 深色主题”切换带有文字，“← 返回编辑器”按钮更醒目，“结果不会保存”的提示以说明条显示。 预览新增“检查条件”复选框，显示读者刚开始时看到的内容（已锁定章节和带原因的“继续”），不保存任何内容；可以逐章通过：回答任务、点击“继续”和“完成本章”，关闭窗口后一切都会被忘记。“我的标记”和“收听本章”按钮位于“阅读设置”旁。

## PR 638 · Changed · Longread editor: header, chapter panel, block gallery

- RU · В редакторе лонгрида шапка стала как в макете: «← Библиотека», название правится на месте, значок «Черновик · версия N», «Сохраняется… / Сохранено», отмена и повтор, переключатель «Компьютер / Планшет / Телефон», «Предпросмотр», «Ещё», «Опубликовать». В панели глав появились «Копия», «Скрыть» и «Удалить» с подтверждением; обложка главы показывает «Глава N из M». В галерее блоков вкладка «Шаблоны» со всеми 15 шаблонами: шаблон вставляется в выбранное место. Колонки редактора стоят как в макете на экранах от 360 до 1920 px. Панель форматирования текста теперь всплывает над выделенным текстом, кнопки и переключатель устройства выглядят как в макете, а при перетаскивании главы или блока место вставки подсвечивается линией.
- EN · The longread editor header now follows the mockup: Back to library, title edited in place, a Draft · version N badge, Saving / Saved, undo and redo, a Desktop / Tablet / Phone switch, Preview, More and Publish. The chapter panel gained Copy, Hide and Delete with confirmation; the chapter cover shows Chapter N of M. The block gallery has a Templates tab with all 15 templates, inserted at the chosen place. The editor columns follow the mockup on screens from 360 to 1920 px. The text formatting bar now floats over the selected text, buttons and the device switch look as in the mockup, and a line marks the drop place while dragging a chapter or a block.
- KK · Лонгрид редакторының тақырыбы макет бойынша жасалды: «← Кітапхана», атауы орнында өңделеді, «Жоба · N нұсқа» белгісі, «Сақталуда… / Сақталды», болдырмау және қайталау, «Компьютер / Планшет / Телефон» ауыстырғышы, «Алдын ала қарау», «Тағы» және «Жариялау». Тарау тақтасында растауы бар «Көшірме», «Жасыру» және «Жою» пайда болды; тарау мұқабасында «N/M тарау» көрсетіледі. Блоктар галереясында 15 үлгінің барлығы бар «Үлгілер» қойындысы бар: үлгі таңдалған орынға қойылады. Редактор бағандары 360-тан 1920 px-ке дейінгі экрандарда макет бойынша тұрады. Мәтінді форматтау тақтасы енді таңдалған мәтіннің үстінде шығады, түймелер мен құрылғы ауыстырғышы макеттегідей көрінеді, ал тарауды немесе блокты сүйреген кезде қою орны сызықпен белгіленеді.
- ZH · 长文编辑器页眉按原型调整：“← 资料库”、就地修改标题、“草稿 · 版本 N”标记、“正在保存… / 已保存”、撤销与重做、“电脑 / 平板 / 手机”切换、“预览”、“更多”和“发布”。章节面板新增“复制”“隐藏”和需确认的“删除”；章节封面显示“第 N 章，共 M 章”。区块库新增含全部 15 个模板的“模板”标签页，模板插入到所选位置。编辑器各栏在 360 至 1920 px 的屏幕上与原型一致。文本格式栏现在浮在所选文字上方，按钮和设备切换与原型一致，拖动章节或区块时会用一条线标出放置位置。

## PR 639 · Changed · Longread editor: properties tabs, «More» menu, publish window

- RU · В редакторе лонгрида панель справа всегда видна и разделена на вкладки «Блок», «Чтение» и «Оформление»; свойства заданий, медиа и блоков со списками правятся там, а на странице виден результат для читателя. В шапке появилось меню «Ещё»: переводы, назначение и ссылка, совместная работа, обмен, сохранение шаблона, «Где используется» (теперь окно) и аналитика. Кнопка «Опубликовать версию» открывает окно: оно показывает, что мешает публикации, замечания по доступности и непереведённые языки, а публикует только после подтверждения.
- EN · In the longread editor the right panel is always visible and split into the tabs Block, Reading and Appearance; the settings of tasks, media and item-list blocks are edited there while the page shows what the reader will see. The header has a More menu: translations, assign and link, collaboration, exchange, save as template, Where used (now a window) and analytics. The Publish version button opens a window that shows what blocks publishing, accessibility remarks and untranslated languages, and publishes only after confirmation.
- KK · Лонгрид редакторында оң жақ панель әрқашан көрінеді және «Блок», «Оқу» және «Көрінісі» қойындыларына бөлінген; тапсырмалар, медиа және тізімді блоктардың параметрлері сонда өңделеді, ал бетте оқырман көретін нәтиже көрсетіледі. Тақырыпта «Тағы» мәзірі пайда болды: аудармалар, тағайындау және сілтеме, бірлесіп жұмыс, алмасу, үлгі ретінде сақтау, «Қайда қолданылады» (енді терезе) және талдау. «Нұсқаны жариялау» түймесі терезе ашады: онда жариялауға не кедергі келтіретіні, қолжетімділік ескертулері және аударылмаған тілдер көрсетіледі, жариялау тек растаудан кейін жүреді.
- ZH · 长文编辑器的右侧面板始终可见，分为“区块”“阅读”“外观”三个标签页；任务、媒体和列表类区块的设置在这里编辑，页面上显示读者看到的效果。页眉新增“更多”菜单：翻译、分配与链接、协作、交换、另存为模板、“使用位置”（现为窗口）和分析。“发布版本”按钮会打开一个窗口，显示阻止发布的问题、无障碍提示和未翻译的语言，确认后才会发布。

## PR 637 · Changed · Longread library: tabs, archive, copy, readers and finishers

- RU · Список лонгридов стал как в макете: вкладки «Все / Мои / Организация / Шаблоны / Архив», столбцы «Где используется», «Читают» и «Дочитали», меню «⋯» с аналитикой, назначением, подключением к курсу, копией, сохранением как шаблон, архивом и удалением. Лонгрид можно скопировать и убрать в архив (читатели и версии не теряются). Окно импорта разделено на «Из файла» и «По коду». После выкладки применится миграция базы (новый столбец архива).
- EN · The longread list now follows the mockup: tabs All / Mine / Organization / Templates / Archive, columns Where used, Readers and Finished, and a ⋯ menu with analytics, assign, attach to a course, copy, save as template, archive and delete. A longread can be copied or archived (readers and versions are kept). The import dialog is split into From a file and By code. A database migration (a new archive column) runs on deploy.
- KK · Лонгридтер тізімі макеттегідей болды: «Барлығы / Менің / Ұйым / Үлгілер / Мұрағат» қойындылары, «Қолданылатын жері», «Оқып жатыр» және «Аяқтады» бағандары, талдау, тағайындау, курсқа қосу, көшірме, үлгі ретінде сақтау, мұрағат және жою қосылған «⋯» мәзірі. Лонгридті көшіруге және мұрағатқа жіберуге болады (оқырмандар мен нұсқалар сақталады). Импорт терезесі «Файлдан» және «Код бойынша» болып бөлінді. Орналастырғанда дерекқор миграциясы (мұрағат бағаны) орындалады.
- ZH · 长文列表现在与原型一致：“全部 / 我的 / 组织 / 模板 / 归档”标签页，“使用位置”“阅读中”“已完成”列，以及包含分析、分配、关联课程、复制、另存为模板、归档和删除的“⋯”菜单。长文可以复制或归档（读者和版本保留）。导入窗口分为“从文件”和“按代码”。部署时会执行一次数据库迁移（新增归档列）。

## PR 636 · Added · Video and audio in a longread: drop zone, cancel, poster frame, RuTube

- RU · Видео и аудио в лонгриде грузятся перетаскиванием и выбором, загрузку можно отменить. Постер можно взять кадром из загруженного видео. Встроенное видео теперь принимает и ссылки RuTube.
- EN · Video and audio in a longread upload by drag and drop or by choosing a file, and an upload can be cancelled. A poster can be taken as a frame from the uploaded video. Embedded video now also accepts RuTube links.
- KK · Лонгридтегі бейне мен аудио сүйреп апару немесе файл таңдау арқылы жүктеледі, жүктеуді тоқтатуға болады. Постерді жүктелген бейнеден кадр ретінде алуға болады. Ендірілген бейне енді RuTube сілтемелерін де қабылдайды.
- ZH · 长文中的视频和音频支持拖放或选择文件上传，上传可以取消。封面可以从已上传的视频截取一帧。嵌入视频现在也接受 RuTube 链接。

## PR 635 · Added · Pictures in a longread: drag and drop, preview, choose from uploaded

- RU · В редакторе лонгрида картинку можно перетащить в зону загрузки или выбрать файлом: видно ход загрузки, а после неё картинка сразу показана на странице. Кнопка «Выбрать из загруженных» берёт уже загруженную картинку, галерея принимает несколько файлов за раз. Работает во всех блоках с картинкой, обложках и фоне раздела.
- EN · In the longread editor a picture can be dragged into the upload zone or chosen as a file: the upload progress is shown and the picture appears on the page right after it. "Choose from uploaded" takes a picture that is already uploaded, and a gallery takes several files at once. It works in every block with a picture, in covers and in the section background.
- KK · Лонгрид редакторында суретті жүктеу аймағына сүйреп апаруға немесе файл ретінде таңдауға болады: жүктеу барысы көрінеді, одан кейін сурет бірден бетте көрсетіледі. «Жүктелгендерден таңдау» түймесі бұрын жүктелген суретті алады, галерея бірнеше файлды бірден қабылдайды. Сурет бар барлық блокта, мұқабада және бөлім фонында жұмыс істейді.
- ZH · 在长文编辑器中，图片可以拖入上传区或通过选择文件上传：会显示上传进度，上传后图片立即出现在页面上。“从已上传中选择”可使用已上传的图片，图库可一次接收多个文件。适用于所有带图片的区块、封面和章节背景。

## PR 634 · Fixed · Video and files of a longread upload and open; each failure says why

- RU · Видео и другие большие файлы в лонгриде снова загружаются: раньше браузер не мог отправить части файла в хранилище. Если файл не загрузился или не открылся, под полем теперь написана причина (проверка файлов не настроена, проверка недоступна, файл заражён, хранилище не открывается) и есть кнопка «Повторить». После выкладки обновите страницу (Ctrl+Shift+R).
- EN · Video and other large files in a longread upload again: the browser used to be unable to send the parts of a file to the storage. When a file does not upload or open, the reason is now written under the field (file checking not set up, checking unavailable, file infected, storage not reachable) with a "Retry" button. After the release refresh the page (Ctrl+Shift+R).
- KK · Лонгридтегі бейне мен басқа үлкен файлдар қайтадан жүктеледі: бұрын браузер файл бөліктерін қоймаға жібере алмайтын. Файл жүктелмесе немесе ашылмаса, өрістің астында себебі жазылады (файлды тексеру бапталмаған, тексеру қолжетімсіз, файл зақымдалған, қойма ашылмайды) және «Қайталау» түймесі бар. Шыққаннан кейін бетті жаңартыңыз (Ctrl+Shift+R).
- ZH · 长文中的视频和其他大文件现在可以再次上传：此前浏览器无法把文件分块发送到存储。文件上传或打开失败时，输入框下方会写明原因（未配置文件检查、检查不可用、文件已感染、存储无法访问），并提供“重试”按钮。发布后请刷新页面（Ctrl+Shift+R）。

## PR 633 · Changed · Longread screens are checked against the mockup in CI

- RU · Экраны лонгридов (библиотека, редактор, чтение, аналитика) теперь автоматически сверяются с макетом: нет горизонтальной прокрутки, эталонные снимки и геометрия макета лежат в репозитории. Для пользователей ничего не меняется; список расхождений записан в план.
- EN · Longread screens (library, editor, reader, analytics) are now checked against the mockup automatically: no sideways scroll, and the reference snapshots and the mockup geometry are in the repository. Nothing changes for users; the list of differences is recorded in the plan.
- KK · Лонгрид экрандары (кітапхана, редактор, оқу, аналитика) енді макетпен автоматты түрде салыстырылады: көлденең айналдыру жоқ, эталон суреттер мен макет геометриясы репозиторийде. Пайдаланушылар үшін ештеңе өзгермейді; айырмашылықтар тізімі жоспарға жазылған.
- ZH · 长文（资料库、编辑器、阅读、分析）页面现在会自动与设计稿比对：没有横向滚动，参考截图和设计稿几何数据已存入仓库。对用户没有变化；差异清单已写入计划。

## PR 632 · Fixed · Pictures of tests open for employees; the module is accepted

- RU · Картинки в вопросах теста снова открываются у сотрудника: ссылка на картинку отвечала всем отказом доступа. Администратору достаточно обновить страницу (Ctrl+Shift+R). Вопросы «картинка с зонами» и «сортировка по карточкам» больше не выходят за край экрана телефона. В результате теста показан номер попытки («Попытка 2 из 3»). В русском интерфейсе над списком тестов сотрудника вместо «Assessments» теперь «Тесты», остальные английские строки раздела переведены. «Обратная связь» убрана из карточки вопроса (сохранённые тексты остаются). Предпросмотр теста без вопросов объясняет, что делать.
- EN · Pictures in test questions open for employees again: the picture link answered everyone with an access refusal. An administrator only needs to refresh the page (Ctrl+Shift+R). The picture-zone and card-sorting questions no longer run past the edge of a phone screen. The test result shows the attempt number ("Attempt 2 of 3"). The question card no longer has the feedback fields (saved texts stay). The preview of a test without questions says what to do.
- KK · Тест сұрақтарындағы суреттер қызметкерде қайта ашылады: сурет сілтемесі барлығына рұқсат бермейтін. Әкімшіге бетті жаңарту жеткілікті (Ctrl+Shift+R). «Аймақтары бар сурет» және «Карточкаларды сұрыптау» сұрақтары телефон экранының шетінен шықпайды. Тест нәтижесінде әрекет нөмірі көрсетіледі («2 әрекет, барлығы 3»). Сұрақ карточкасында «Кері байланыс» өрістері жоқ (сақталған мәтіндер қалады). Сұрағы жоқ тесттің алдын ала қарауы не істеу керегін түсіндіреді.
- ZH · 员工现在可以再次打开测试题中的图片：图片链接之前对所有人返回拒绝访问。管理员只需刷新页面（Ctrl+Shift+R）。“图片区域”和“卡片分类”题目不再超出手机屏幕边缘。测试结果显示尝试序号（“第2次，共3次”）。题目卡片中不再有反馈字段（已保存的文本保留）。没有题目的测试预览会说明下一步该做什么。

## PR 631 · Changed · Filters of the test analytics and the review queue

- RU · В подробностях по попыткам все фильтры подписаны одним шрифтом, «Самостоятельно» не рвётся посреди слова, кнопка «Применить» не прижата к полю. В проверке ответов подписи полей отделены от самих полей.
- EN · In the attempt details every filter label has one look, "Standalone" no longer breaks in the middle of a word, and the "Apply" button is no longer pressed against the field. In the answer review the labels are separated from their fields.
- KK · Талпыныс бойынша егжей-тегжейде барлық сүзгі жазбасы бірдей көрінеді, «Өздігінен» сөзі ортасынан бөлінбейді, «Қолдану» түймесі өріске жабыспайды. Жауаптарды тексеруде жазбалар өрістерден бөлек тұр.
- ZH · 尝试详情中所有筛选标签样式一致，“独立”不再从词中间断开，“应用”按钮不再紧贴输入框。答案审核中，标签与输入框之间留有间距。

## PR 630 · Changed · Employee screens: start card, points in words, result while a person checks

- RU · У сотрудника: экран начала с числом вопросов, временем, проходным баллом и попытками и кнопкой «Начать тест»; «балл» вместо «pt»; «Отметить, чтобы вернуться» не налезает на ответы; у вопроса с пропусками не показывается служебный номер. Пока ручные ответы не проверены, результат показывает «Ожидает проверки», набранное автоматически, число ждущих вопросов и время, а «Разбор ответов» — список ответов с отметками «проверено автоматически» и «ждёт проверки». Вопрос и навигация используют ширину экрана.
- EN · For employees: a start screen with the number of questions, time, passing score and attempts and a "Start test" button; "points" instead of "pt"; "Flag to come back" no longer overlaps the answers; the fill-in-the-blank question no longer shows an internal id. While manual answers wait for a person, the result shows "Pending review", the automatic score, the number of waiting questions and the time, and "Answer review" lists the answers marked "checked automatically" or "waiting for review". The question and the navigation use the screen width.
- KK · Қызметкер үшін: сұрақ саны, уақыт, өту балы және әрекеттері бар бастау экраны және «Тестті бастау» түймесі; «pt» орнына «балл»; «Қайту үшін белгілеу» жауаптарға төселмейді; бос орынды толтыру сұрағында қызметтік нөмір көрсетілмейді. Қолмен тексерілетін жауаптар күтіп тұрғанда нәтиже «Тексеруді күтуде», автоматты балл, күтіп тұрған сұрақ саны мен уақытты көрсетеді, ал «Жауаптарды талдау» жауаптар тізімін «автоматты тексерілді» және «тексеруді күтуде» белгілерімен береді. Сұрақ пен навигация экран енін пайдаланады.
- ZH · 员工端：开始页显示题目数、时间、及格分和尝试次数，并有“开始测试”按钮；用“分”代替“pt”；“标记以便返回”不再遮挡答案；填空题不再显示内部编号。人工答案待审核时，结果显示“等待审核”、自动得分、待审核题数和用时，“答案回顾”列出答案并标注“已自动检查”或“等待审核”。题目和导航使用整个屏幕宽度。

## PR 629 · Changed · Test settings use the page, "Where it is used" is a table

- RU · Настройки теста: карточки в две колонки на широком экране, короткие поля по два в ряд, у каждого флажка строка пояснения. «Где используется» теперь таблица: где, тип, срок.
- EN · Test settings: cards in two columns on a wide screen, short fields two in a row, every checkbox has a line of explanation. "Where it is used" is now a table: where, type, due date.
- KK · Тест баптаулары: кең экранда карточкалар екі бағанда, қысқа өрістер екіден қатарда, әр жалаушаның түсіндірме жолы бар. «Қайда қолданылады» енді кесте: қайда, түрі, мерзімі.
- ZH · 测试设置：宽屏上卡片分两列，短字段两个一行，每个复选框都有一行说明。“使用位置”现为表格：位置、类型、截止日期。

## PR 628 · Changed · Save bar of the test editor and empty states

- RU · Панель несохранённых изменений в редакторе теста стала плотной плашкой с тенью и кнопкой «Отменить изменения», на телефоне занимает всю ширину. Подписи полей одного размера на всех вкладках. Пустые вкладки «Где используется» и «Анкета» объясняют, что делать дальше.
- EN · The unsaved-changes bar of the test editor is now a solid plate with a shadow and a "Discard changes" button, full width on a phone. Field labels have one size on all tabs. The empty "Where it is used" and survey tabs explain what to do next.
- KK · Тест редакторындағы сақталмаған өзгерістер тақтасы көлеңкесі бар тығыз тақта болды, «Өзгерістерді болдырмау» түймесі бар, телефонда толық енде. Өріс жазбалары барлық қойындыда бірдей өлшемде. «Қайда қолданылады» және сауалнама бос қойындылары келесі қадамды түсіндіреді.
- ZH · 测试编辑器中的未保存更改栏现为带阴影的实色面板，带有“撤销更改”按钮，在手机上占满宽度。各标签页的字段标签字号一致。空的“使用位置”和问卷标签页会说明下一步该做什么。

## PR 626 · Fixed · Pictures of tests open in the editor and for employees

- RU · Картинки теста снова открываются: адреса вида «…/<номер>.png» и «…/<номер>.jpg» веб-прокси принимал за файлы сайта, а не за запросы к API, поэтому ссылка на картинку не приходила («ответ сервера 0»). Администратору ничего менять не нужно, достаточно обновить страницу (Ctrl+Shift+R).
- EN · Pictures of tests open again: addresses ending in ".png" or ".jpg" were taken by the web proxy for site files instead of API requests, so the link to the picture never arrived ("server answer 0"). Administrators need to change nothing; reload the page (Ctrl+Shift+R).
- KK · Тест суреттері қайта ашылады: «.png» және «.jpg» аяқталатын мекенжайларды веб-прокси API сұрауы емес, сайт файлдары деп қабылдап, сурет сілтемесі келмей жатты («сервер жауабы 0»). Әкімшіге ештеңе өзгертудің қажеті жоқ, бетті жаңарту жеткілікті (Ctrl+Shift+R).
- ZH · 测试图片可以再次打开：以“.png”或“.jpg”结尾的地址曾被网页代理当作站点文件而不是 API 请求，因此图片链接一直没有返回（“服务器响应 0”）。管理员无需任何设置，刷新页面即可（Ctrl+Shift+R）。

## PR 627 · Changed · The test editor looks like the mockup

- RU · Редактор теста оформлен по макету: цвета, шрифты Inter и Space Grotesk, вкладки с подчёркиванием, карточки в две колонки на ноутбуке и в три на широком экране, открытый вопрос на всю ширину с «Содержанием» слева. Остальные разделы не менялись. Отдельное действие «Редактировать» у вопросов убрано: первый вопрос открыт сразу, остальные открываются из «Содержания».
- EN · The test editor follows the mockup: colours, the Inter and Space Grotesk fonts, tabs with an underline, cards in two columns on a laptop and three on a wide screen, the opened question across the full width with the contents on the left. Other sections are unchanged. The "Edit" button of a question is gone: the first question is open at once, the others open from the contents.
- KK · Тест редакторы макет бойынша жасалды: түстер, Inter және Space Grotesk қаріптері, асты сызылған қойындылар, ноутбукте екі бағанды, кең экранда үш бағанды карточкалар, ашық сұрақ толық енде, сол жақта «Мазмұн». Қалған бөлімдер өзгерген жоқ. Сұрақтағы «Өңдеу» түймесі алынды: бірінші сұрақ бірден ашық, қалғандары мазмұннан ашылады.
- ZH · 测试编辑器按原型样式调整：颜色、Inter 与 Space Grotesk 字体、带下划线的标签页、笔记本上两列和宽屏上三列的卡片、左侧目录加整宽的当前题目。其他部分不变。题目上的“编辑”按钮已取消：第一题默认展开，其余题目从目录打开。

## PR 626 · Changed · Picture drop zone and readable picture errors in tests

- RU · Картинку в тесте можно перетащить в зону «Перетащите картинку сюда или выберите файл»; вместо одной длинной ошибки показывается причина: файл не подходит, слишком большой, загрузка не прошла или картинка не открылась из хранилища.
- EN · A picture in a test can be dropped into the "Drop a picture here or choose a file" zone; instead of one long error the reason is shown: the file does not fit, is too large, the upload failed or the picture did not open from the storage.
- KK · Тестегі суретті «Суретті осында сүйреңіз немесе файлды таңдаңыз» аймағына сүйреуге болады; бір ұзын қатенің орнына себебі көрсетіледі: файл сәйкес емес, тым үлкен, жүктеу сәтсіз немесе сурет қоймадан ашылмады.
- ZH · 测试中的图片可以拖入“将图片拖到此处或选择文件”区域；不再显示一条冗长的错误，而是给出原因：文件不合适、过大、上传失败或图片无法从存储打开。

## PR 625 · Fixed · Test list actions stay in one line

- RU · В списке тестов кнопки строки больше не переносятся: «Открыть» (или «Опубликовать»), «Назначить» и меню «⋮» стоят в одну линию, ссылка и QR доступны в меню «Назначения и ссылка».
- EN · The test list row buttons no longer wrap: "Open" (or "Publish"), "Assign" and the "⋮" menu stay in one line, and "Link and QR" moved into the menu.
- KK · Тест тізімінде жол түймелері енді жаңа жолға түспейді: «Ашу» (немесе «Жариялау»), «Тағайындау» және «⋮» мәзірі бір сызықта, «Сілтеме және QR» мәзірге көшірілді.
- ZH · 测试列表中每行的按钮不再换行：“打开”（或“发布”）、“分配”和“⋮”菜单排成一行，“链接和二维码”移入菜单。

## PR 625 · Added · Ready sample test and automatic check of the Tests module

- RU · В системе появился готовый тест «Безопасность на рабочем месте» на 10 вопросов всех видов, с картинками: он создаётся сам при запуске, опубликован и назначен администраторам, его можно пройти и посмотреть как образец. Также добавлен скрипт, который проверяет весь модуль тестов на любом стенде. Администратору: удалённый образец не возвращается; чтобы не создавать образец, задайте SEED_SAMPLE_ASSESSMENT=false.
- EN · A ready test "Workplace safety" with 10 questions of every kind and pictures now appears in the system: it is created on start, published and assigned to administrators, so it can be taken and viewed as a sample. A script that checks the whole Tests module on any environment was also added. For administrators: a deleted sample does not come back; to skip creating it, set SEED_SAMPLE_ASSESSMENT=false.
- KK · Жүйеде барлық түрдегі 10 сұрақтан және суреттерден тұратын дайын «Жұмыс орнындағы қауіпсіздік» тесті пайда болды: ол іске қосылғанда өзі жасалады, жарияланады және әкімшілерге тағайындалады, оны үлгі ретінде өтіп, көруге болады. Сондай-ақ кез келген ортада тесттер модулін тексеретін скрипт қосылды. Әкімшіге: жойылған үлгі қайтып келмейді; үлгіні жасамау үшін SEED_SAMPLE_ASSESSMENT=false беріңіз.
- ZH · 系统中新增现成的“工作场所安全”测试：包含 10 道各类题型并带图片，启动时自动创建、发布并分配给管理员，可作为示例完成和查看。同时新增可在任何环境检查整个测试模块的脚本。对管理员：已删除的示例不会再出现；如不想创建示例，请设置 SEED_SAMPLE_ASSESSMENT=false。

## PR 624 · Changed · Test list actions and grouped settings

- RU · В строке списка тестов появились кнопки «Открыть», «Назначить» и «Ссылка и QR», редкие действия собраны в меню «⋮», таблица помещается в экран без обрезки. Настройки теста разбиты на группы «Основные», «Прохождение» и «Дополнительные», а соавторы и создатель вынесены отдельным блоком в конце. Администратору: данные тестов не менялись.
- EN · The test list row now has "Open", "Assign" and "Link and QR" buttons, rare actions are in the "⋮" menu, and the table fits the screen without clipping. Test settings are split into "Main", "Taking the test" and "Additional" groups, and co-authors and the creator are a separate block at the end. For administrators: test data did not change.
- KK · Тест тізімінің жолында «Ашу», «Тағайындау» және «Сілтеме және QR» түймелері пайда болды, сирек әрекеттер «⋮» мәзіріне жиналды, кесте экранға кесілместен сыяды. Тест баптаулары «Негізгі», «Өту» және «Қосымша» топтарына бөлінді, ал бірлескен авторлар мен жасаушы соңында бөлек блокта тұр. Әкімшіге: тест деректері өзгерген жоқ.
- ZH · 测试列表的每一行新增“打开”“分配”和“链接和二维码”按钮，不常用的操作收进“⋮”菜单，表格完整显示不再被裁切。测试设置分为“基本”“答题”和“其他”三组，共同作者和创建者作为单独区块放在最后。对管理员：测试数据未改变。

## PR 623 · Changed · Test preview that always opens

- RU · Предпросмотр теста открывается всегда, даже если тест не заполнен: пустой текст и пустые варианты помечены прямо в нём, а над ним показан список того, что не заполнено, с кнопкой «Исправить», которая ведёт к нужному вопросу или вкладке. Появились переключатель «Компьютер, Планшет, Телефон», «С начала» и выбор вопроса, с которого начать. Администратору: данные тестов не менялись.
- EN · The test preview now always opens, even when the test is not filled in: empty text and empty options are marked inside it, and above it a list shows what is missing with a "Fix" button that leads to the question or tab. A Computer, Tablet and Phone switch, "From the start" and a choice of the question to start from were added. For administrators: test data did not change.
- KK · Тестті алдын ала қарау тест толтырылмаса да әрдайым ашылады: бос мәтін мен бос нұсқалар соның ішінде белгіленеді, үстінде не толтырылмағаны көрсетілген тізім және қажетті сұраққа немесе бетке апаратын «Түзету» түймесі бар. «Компьютер, Планшет, Телефон» ауыстырғышы, «Басынан» және бастайтын сұрақты таңдау қосылды. Әкімшіге: тест деректері өзгерген жоқ.
- ZH · 即使测试尚未填写完整，预览也总能打开：空文字和空选项会直接在预览中标出，上方列出未填写的内容，并提供“去修改”按钮跳转到相应问题或标签页。新增“电脑、平板、手机”切换、“从头开始”以及选择起始问题。对管理员：测试数据未改变。

## PR 622 · Changed · Test screens and look with a sample

- RU · Вкладка теста «Экраны и вид» разделена на «Экран начала», «Экран конца» и «Оформление»; картинка начального экрана загружается прямо здесь, а справа виден образец «Так увидит сотрудник» с переключателем начала и конца. Администратору: картинка прежняя (материал теста), её поле перенесено из «Основного», данные не менялись. В «Оформлении» появился выбор формы кнопок: скруглённые, прямоугольные, овальные.
- EN · The test tab "Screens and look" is split into "Start screen", "End screen" and "Look"; the start-screen picture is uploaded right here, and a "What the employee sees" sample with a start/end switch is shown beside it. For administrators: the picture is the same as before (the test material), its field moved from "Main", data did not change. "Look" now lets you choose the button shape: rounded, square or pill.
- KK · Тесттің «Экрандар мен көрініс» бетінде «Бастау экраны», «Аяқтау экраны» және «Рәсімдеу» бөлімдері бар; бастау экранының суреті осы жерде жүктеледі, оң жақта басы мен соңын ауыстыратын «Қызметкер былай көреді» үлгісі көрінеді. Әкімшіге: сурет бұрынғыдай (тест материалы), оның өрісі «Негізгіден» көшті, деректер өзгерген жоқ. «Рәсімдеуде» түймелер пішінін таңдауға болады: дөңгелектелген, төртбұрышты, сопақ.
- ZH · 测试的“屏幕与外观”标签页分为“开始页”“结束页”和“外观”；开始页图片直接在此上传，右侧显示可切换开始/结束的“员工看到的样子”示例。对管理员：图片仍是原来的测试资料，其字段已从“基本”移到这里，数据未改变。“外观”中可选择按钮形状：圆角、方角、胶囊形。

## PR 621 · Changed · Test question fields: folded extras and a sample

- RU · В вопросе теста баллы, способ начисления и обратная связь собраны в блок «Дополнительно» с подсказкой у каждого поля; картинка и материал вопроса и вариантов загружаются файлом, ссылка на картинку лежит отдельно под «Вставить по ссылке». Пары, порядок, пропуски и короткий ответ редактируются отдельными компактными формами. Рядом с ответами каждого типа показан образец «Так увидит сотрудник», он меняется при вводе. Администратору: данные тестов не менялись.
- EN · In a test question the points, the scoring method and the feedback are in a "More" block with a hint for every field; the picture and material of a question and its options are uploaded as files, and the picture link is kept apart under "Insert by link". Pairs, order, blanks and short answers have their own compact forms. Next to the answers of every type a "What the employee sees" sample is shown and follows the input. For administrators: test data did not change.
- KK · Тест сұрағында балдар, есептеу тәсілі және кері байланыс әр өріске ұсынысы бар «Қосымша» блогына жиналды; сұрақ пен нұсқалардың суреті мен материалы файл ретінде жүктеледі, сурет сілтемесі «Сілтеме арқылы салу» астында бөлек тұр. Жұптар, реттілік, бос орындар және қысқа жауап жеке ықшам пішіндермен өңделеді. Әр түрдің жауаптарының жанында «Қызметкер былай көреді» үлгісі көрсетіледі және енгізумен бірге өзгереді. Әкімшіге: тест деректері өзгерген жоқ.
- ZH · 测试问题中的分值、计分方式和反馈集中在带有逐项提示的“更多”区块；问题和选项的图片与资料以文件上传，图片链接单独放在“通过链接插入”下。配对、排序、填空和简答题有各自紧凑的编辑表单。每种题型的答案旁边会显示随输入变化的“员工看到的样子”示例。对管理员：测试数据未改变。

## PR 620 · Changed · Test questions without a title, options on the page

- RU · В редакторе теста у вопроса больше нет поля «Название вопроса»: в «Содержании», списках и отчётах вопрос называется по первым словам текста (название, заданное раньше, сохраняется). «+ Новый вопрос» раскрывает список типов с подсказками, а варианты ответов идут сразу под текстом: Enter добавляет следующий вариант. Вопрос без текста подсвечивается, предпросмотр работает и с ним, но опубликовать тест без текста вопроса нельзя. Администратору: данные тестов не менялись.
- EN · The test editor no longer has a "Question title" field: the contents, lists and reports name a question by the first words of its text (a title set earlier is kept). "+ New question" opens a list of types with hints, and the answer options sit right under the text: Enter adds the next option. A question without text is highlighted and the preview works with it, but a test with a question without text cannot be published. For administrators: test data did not change.
- KK · Тест редакторында сұрақта «Сұрақ атауы» өрісі жоқ: мазмұнда, тізімдерде және есептерде сұрақ мәтіннің алғашқы сөздерімен аталады (бұрын берілген атау сақталады). «+ Жаңа сұрақ» түрлердің тізімін ұсыныстармен ашады, ал жауап нұсқалары мәтіннің дәл астында тұр: Enter келесі нұсқаны қосады. Мәтінсіз сұрақ бөлектеледі, алдын ала қарау онымен де жұмыс істейді, бірақ мәтіні жоқ сұрағы бар тестті жариялау мүмкін емес. Әкімшіге: тест деректері өзгерген жоқ.
- ZH · 测试编辑器里的问题不再有“问题名称”字段：目录、列表和报告按问题文字的前几个词命名（此前设置的名称会保留）。“+ 新问题”展开带提示的题型列表，答案选项直接位于文字下方：按 Enter 添加下一个选项。没有文字的问题会被标出，预览仍可使用，但含有无文字问题的测试无法发布。对管理员：测试数据未改变。

## PR 619 · Changed · Test editor: contents panel and tab order

- RU · В редакторе теста вкладки идут по порядку работы: «Основное», «Экраны и вид», «Вопросы», «Настройки», «Анкета», «Предпросмотр», «Где используется». На вкладке «Вопросы» слева появилась панель «Содержание» (экран начала, вопросы по номерам с типом, экран конца, стрелки порядка), под ней кнопки добавления вопроса; на узком экране панель превращается в список «Перейти к…». Копирование, возврат в черновики и архив собраны в меню «Ещё». Панель «Сохранить изменения» закреплена внизу и показывает время последнего сохранения. Администратору: данные тестов не менялись.
- EN · In the test editor the tabs follow the order of work: "Basics", "Screens and look", "Questions", "Settings", "Feedback form", "Preview", "Where it is used". The "Questions" tab has a "Contents" panel on the left (title screen, numbered questions with their type, final screen, order arrows) with the add-question buttons below it; on a narrow screen the panel becomes a "Go to…" list. Copy, return to drafts and archive are in the "More" menu. The "Save changes" bar sticks to the bottom and shows the time of the last save. For administrators: test data did not change.
- KK · Тест редакторында беттер жұмыс ретімен тұр: «Негізгі», «Экрандар және көрінісі», «Сұрақтар», «Баптаулар», «Сауалнама», «Алдын ала қарау», «Қайда қолданылады». «Сұрақтар» бетінің сол жағында «Мазмұны» тақтасы бар (бастапқы экран, нөмірленген сұрақтар мен олардың түрі, соңғы экран, ретті өзгерту көрсеткілері), астында сұрақ қосу түймелері; тар экранда тақта «Өту…» тізіміне айналады. Көшіру, жобаға қайтару және мұрағат «Тағы» мәзіріне жиналды. «Өзгерістерді сақтау» тақтасы төменге бекітілген және соңғы сақтау уақытын көрсетеді. Әкімшіге: тест деректері өзгерген жоқ.
- ZH · 测试编辑器的标签页按工作顺序排列：“基本信息”、“界面与外观”、“题目”、“设置”、“反馈问卷”、“预览”、“使用位置”。“题目”页左侧新增“目录”面板（开始页面、带题型的编号问题、结束页面、排序箭头），下方是添加问题按钮；窄屏上面板变为“跳转到…”列表。复制、退回草稿和归档集中到“更多”菜单。“保存更改”栏固定在底部并显示上次保存时间。对管理员：测试数据未改变。

## PR 618 · Fixed · Sign-in form fits its card

- RU · На широких экранах поля формы входа больше не выходят за карточку, подсказка и ссылки не слипаются с соседними элементами, подпись «Табельный номер» в переключателе не переносится. Администратору: ничего проверять не нужно.
- EN · On wide screens the sign-in form fields no longer stick out of the card, the hint and links no longer run into their neighbours, and the "Employee number" label of the switch no longer wraps. For administrators: nothing to check.
- KK · Кең экрандарда кіру формасының өрістері енді картадан шықпайды, нұсқау мен сілтемелер көршілес элементтермен жабыспайды, ауыстырғыштағы «Табель нөмірі» жазуы көшірілмейді. Әкімшіге: тексеретін ештеңе жоқ.
- ZH · 在宽屏上，登录表单的输入框不再超出卡片，提示和链接不再与相邻元素挤在一起，切换开关中的“工号”标签不再换行。对管理员：无需检查。

## PR 617 · Changed · Sign-in pages and appearance settings reworked

- RU · Страницы входа стали понятнее: выбор «Почта / Табельный номер / QR» оформлен как переключатель, вместо «Как в вашей карточке» спрашивается «Ф.И.О.» (достаточно фамилии или полного Ф.И.О. как в удостоверении), вход по QR показывает QR организации для телефона, форма активации помещается на экран, страница входа по бейджу оформлена как остальные, кнопки видны. На устройстве запоминается только организация (номер и Ф.И.О. предлагает автозаполнение браузера, пароль не хранится нигде). Администратору: в «Оформлении» появились вкладки (основное, цвета, готовые схемы, стартовые страницы, импорт и экспорт), перевод на все языки и фоновые картинки для входа, активации и бейджа с настраиваемым затемнением.
- EN · Sign-in pages are clearer: the "Email / Employee number / QR" choice is a switch, the form asks for the "Full name" (a last name or the full name as in the ID document is enough) instead of "As in your card", QR sign-in shows the organization QR for a phone, the activation form fits the screen, the badge sign-in page looks like the others, and all buttons are visible. Only the organization is remembered on the device (the browser autofill offers the number and full name; the password is never stored). For administrators: "Appearance" now has tabs (general, colors, ready schemes, start pages, import / export), is translated into all languages and offers background pictures for sign-in, activation and badge pages with adjustable dimming.
- KK · Кіру беттері түсінікті болды: «Пошта / Табель нөмірі / QR» таңдауы ауыстырғыш болып жасалды, «Карточкаңыздағыдай» орнына «Т.А.Ә.» сұралады (тек тегі немесе жеке куәліктегідей толық Т.А.Ә. жеткілікті), QR арқылы кіру телефонға арналған ұйымның QR кодын көрсетеді, активтендіру формасы экранға сыяды, бейдж арқылы кіру беті басқалар сияқты жасалды, түймелер көрінеді. Құрылғыда тек ұйым есте сақталады (нөмір мен Т.А.Ә.-ні браузердің автотолтыруы ұсынады, құпия сөз ешқайда сақталмайды). Әкімшіге: «Безендіруде» беттер (негізгі, түстер, дайын схемалар, бастапқы беттер, импорт және экспорт), барлық тілдерге аударма және кіру, активтендіру мен бейдж беттері үшін реттелетін күңгірттенуі бар фон суреттері пайда болды.
- ZH · 登录页面更清晰：“邮箱 / 工号 / 二维码”选择改为切换开关，不再询问“与您的卡片一致”，而是询问“姓名”（只填姓氏或按身份证件填写全名均可），二维码登录会显示供手机扫描的组织二维码，激活表单可完整显示在屏幕上，徽章登录页与其他页面风格一致，按钮均可见。本设备只记住组织（工号和姓名由浏览器自动填充提供，密码不会被保存）。对管理员：“外观”页新增标签页（常规、颜色、现成方案、起始页、导入导出），已翻译为所有语言，并可为登录、激活和徽章页设置背景图及可调的暗化程度。

## PR 607 · Added · Protection against documentation drifting from the code

- RU · Документация теперь не может молча отстать от кода: у каждого модуля приложения есть паспорт (область, контракт, термин, наблюдаемость), типы блоков, вопросов, событий проверок и уведомлений описаны в документах, а изменение страниц или контроллеров без записи в журнале изменений блокирует слияние. Раз в месяц автоматически создаётся задача со списком расхождений. Для администратора: изменений в работе приложения нет.
- EN · Documentation can no longer fall behind the code unnoticed: every application module has a passport (area, contract, term, monitoring), the types of blocks, questions, check events and notifications are described in the documents, and a change to pages or controllers without a changelog entry blocks the merge. Once a month an issue with the list of differences is created automatically. For administrators: nothing changes in how the application works.
- KK · Құжаттама енді кодтан байқалмай артта қала алмайды: қолданбаның әр модулінің паспорты бар (сала, келісімшарт, термин, бақылау), блоктар, сұрақтар, тексеру оқиғалары мен хабарламалардың түрлері құжаттарда сипатталған, ал беттер мен контроллерлерді өзгерістер журналындағы жазбасыз өзгерту біріктіруді бөгейді. Айына бір рет айырмашылықтар тізімі бар тапсырма автоматты түрде жасалады. Әкімші үшін: қолданбаның жұмысы өзгермейді.
- ZH · 文档现在不会再悄悄落后于代码：应用的每个模块都有档案（领域、约定、术语、监控），区块、题目、检查事件和通知的类型都已在文档中说明；修改页面或控制器却没有更新日志条目时，将无法合并。每月会自动创建一个列出差异的任务。对管理员而言：应用的使用方式没有变化。

## PR 606 · Added · Short contracts for every area

- RU · Для каждой области приложения есть короткий контракт: состояния, правила, ошибки и права по ролям. Администратору: по ним можно быстро понять, что может каждая роль и какие ответы даёт система. Поведение приложения не менялось.
- EN · Every area of the application now has a short contract: states, rules, errors and rights by role. For administrators: they show quickly what each role may do and which answers the system gives. Application behavior did not change.
- KK · Қолданбаның әр саласы үшін қысқа келісімшарт бар: күйлер, ережелер, қателер және рөлдер бойынша құқықтар. Әкімшіге: олар әр рөл не істей алатынын және жүйе қандай жауап беретінін тез түсінуге көмектеседі. Қолданба мінез-құлқы өзгерген жоқ.
- ZH · 应用的每个领域现在都有简短的约定：状态、规则、错误和按角色划分的权限。管理员可据此快速了解每个角色能做什么、系统会返回什么。应用行为没有变化。

## PR 605 · Changed · API contracts split by area

- RU · Описание API разделено по областям: настройки, сессии, листы наблюдения, наблюдатели, аналитика и надёжность чек-листов, лонгриды, тесты, отчёты, оргструктура и общие правила. Все старые ссылки продолжают работать через оглавление. Администратору: документация находится быстрее, поведение API не менялось.
- EN · The API description is now split by area: checklist settings, sessions, observation sheets, observers, analytics and reliability, longreads, tests, reports, organization structure and common rules. Every old link still works through the table of contents. For administrators: the documentation is faster to navigate, API behavior did not change.
- KK · API сипаттамасы салалар бойынша бөлінді: чек-парақ баптаулары, сессиялар, бақылау парақтары, бақылаушылар, аналитика және сенімділік, лонгридтер, тесттер, есептер, ұйым құрылымы және жалпы ережелер. Барлық ескі сілтемелер мазмұн арқылы жұмыс істей береді. Әкімшіге: құжаттаманы табу жылдамдады, API мінез-құлқы өзгерген жоқ.
- ZH · API 说明现已按领域拆分：检查表设置、会话、观察表、观察员、分析与可靠性、长文、测试、报告、组织结构和通用规则。所有旧链接仍可通过目录打开。管理员注意：文档查找更快，API 行为没有变化。

## PR 604 · Added · Monitoring and release checks for every area

- RU · Для очереди событий, отправки писем и Telegram, лонгридов, тестов и отчётов появились метрики и оповещения. Для выпуска добавлены обязательные проверки: открытие главы лонгрида, отправка сообщения и очередь событий. Администратору: таблица метрик и сценарии сбоев в разделе наблюдаемости документации.
- EN · Metrics and alerts now cover the event queue, e-mail and Telegram delivery, longreads, tests and reports. The release gate requires three new checks: opening a longread chapter, sending a message and the event queue. For administrators: the metric table and failure scenarios are in the observability documentation.
- KK · Оқиғалар кезегі, пошта мен Telegram жіберу, лонгридтер, тесттер және есептер үшін метрикалар мен ескертулер қосылды. Шығарылым үшін үш міндетті тексеру қосылды: лонгрид тарауын ашу, хабарлама жіберу және оқиғалар кезегі. Әкімшіге: метрикалар кестесі мен ақау сценарийлері бақылау құжаттамасында.
- ZH · 事件队列、邮件和 Telegram 发送、长文、测试与报告现在都有指标和告警。发布检查新增三项必选项：打开长文章节、发送消息和事件队列。管理员可在可观测性文档中查看指标表和故障处理流程。

## PR 603 · Added · What's new for administrators

- RU · В журнале изменений теперь у каждой записи есть номер PR, раздел и текст на четырёх языках. Администратор читает его на странице «Что нового» в меню настроек.
- EN · Every changelog entry now has a PR number, a section and a text in four languages. Administrators read it on the "What's new" page in the settings menu.
- KK · Енді өзгерістер журналының әр жазбасында PR нөмірі, бөлім және төрт тілдегі мәтін бар. Әкімші оны баптаулар мәзіріндегі «Жаңалықтар» бетінде оқиды.
- ZH · 现在每条更新记录都有 PR 编号、分类和四种语言的文字。管理员可在设置菜单的“新功能”页面中查看。

## PR 602 · Added · Offline longread chapters

- RU · Скачивайте главы лонгридов заранее и открывайте их без сети. Позиция чтения и завершение глав синхронизируются при подключении.
- EN · Download longread chapters in advance and open them offline. Your reading position and completed chapters sync when you reconnect.
- KK · Лонгрид тарауларын алдын ала жүктеп алып, желісіз ашыңыз. Желіге қосылғанда оқу орны мен аяқталған тараулар синхрондалады.
- ZH · 提前下载长文章节，离线也能阅读。重新联网后会同步阅读位置和已完成的章节。

## PR 601 · Added · Slide mode and chapter reward

- RU · Главу лонгрида можно читать как слайды с выбранным переходом между ними. За пройденную главу читатель получает короткое поощрение; автор настраивает его в главе.
- EN · A longread chapter can be read as slides with a chosen transition between them. A reader gets a short reward for finishing a chapter; the author sets it up in the chapter.
- KK · Лонгрид тарауын слайд ретінде, слайдтар арасындағы таңдалған ауысумен оқуға болады. Оқырман тарауды аяқтағаны үшін қысқа көтермелеу алады; оны автор тарауда баптайды.
- ZH · 长文章节可以按幻灯片阅读，并可选择切换效果。读者读完一章会得到简短的奖励，作者在章节中设置。

## PR 600 · Added · Longread collaboration

- RU · В карточке лонгрида можно пригласить редактора и открыть журнал правок. Авторы могут редактировать разные блоки одновременно и видеть сохранённые правки коллег без перезагрузки.
- EN · Invite an editor and view the change history from the longread card. Authors can edit separate blocks at the same time and see each other's saved changes without reloading.
- KK · Лонгрид карточкасынан редакторды шақыруға және өзгерістер журналын ашуға болады. Авторлар әртүрлі блоктарды қатар өңдеп, әріптестерінің сақталған түзетулерін бетті жаңартпай көре алады.
- ZH · 可从长文卡片邀请编辑者并查看修改记录。作者可以同时编辑不同的内容块，无需刷新页面即可看到同事已保存的修改。

## PR 599 · Added · Longread characters

- RU · В лонгрид можно добавить анимированного персонажа или смайлик. Организация может подключить адаптер ИИ для оживления рисунков с проверкой результата автором.
- EN · Longreads support animated characters and smileys. Organizations can connect an AI adapter to animate drawings for author review.
- KK · Лонгридке анимацияланған кейіпкерді немесе смайликті қосуға болады. Ұйым суреттерді жандандыру үшін ЖИ адаптерін қоса алады, нәтижені автор тексереді.
- ZH · 长文可添加动画角色或笑脸。组织可以连接 AI 适配器，让绘图动起来并由作者审核结果。

## PR 598 · Added · Longread templates

- RU · Новый лонгрид можно начать с готового шаблона (инструкция, регламент, онбординг, разбор случая) или с шаблона своей организации. Любой лонгрид можно сохранить как шаблон: файлы, тесты и результаты в него не попадают.
- EN · A new longread can start from a ready-made template (instruction, regulation, onboarding, case study) or from a template of your organization. Any longread can be saved as a template; files, tests and results are not included.
- KK · Жаңа лонгридті дайын үлгіден (нұсқаулық, регламент, онбординг, жағдайды талдау) немесе ұйымыңыздың үлгісінен бастауға болады. Кез келген лонгридті үлгі ретінде сақтауға болады: файлдар, тесттер және нәтижелер кірмейді.
- ZH · 新长文可以从现成模板（说明、制度、入职、案例分析）或贵组织的模板开始。任何长文都可以另存为模板，文件、测试和结果不会包含在内。

## PR 597 · Added · Longread interactions and chapter feedback

- RU · В аналитике лонгрида видны время в главах, взаимодействия с блоками и места выхода. Читатели могут оценивать главу и задавать вопросы, а авторы отвечают через аналитику.
- EN · Longread analytics shows chapter time, block interactions and exits. Readers can rate chapters and ask questions. Authors can reply from analytics.
- KK · Лонгрид аналитикасы тарауларға кеткен уақытты, блоктармен әрекеттерді және оқу тоқтаған жерлерді көрсетеді. Оқырмандар тарауды бағалап, сұрақ қоя алады. Авторлар аналитикадан жауап бере алады.
- ZH · 长文分析显示章节阅读时长、内容块互动和离开位置。读者可以评价章节并提问，作者可以在分析页面回复。

## PR 546–564, 586–596 · Added · Longread as a standalone material

- RU · Лонгрид стал самостоятельным материалом: его создают вне курса, раскладывают по папкам, назначают сотрудникам по ссылке и QR-коду, подключают в курсы. Добавлены новые блоки, оформление, предпросмотр как читатель, поиск, закладки и заметки, языковые версии, печать и PDF, аналитика по месту прохождения.
- EN · A longread became a standalone material: it is created outside a course, kept in folders, assigned to employees by link and QR code and attached to courses. New blocks, theming, preview as a reader, search, bookmarks and notes, language versions, print and PDF, and analytics by place of study were added.
- KK · Лонгрид дербес материалға айналды: оны курстан тыс жасайды, қалталарға салады, қызметкерлерге сілтеме және QR-код арқылы тағайындайды, курстарға қосады. Жаңа блоктар, безендіру, оқырман ретінде алдын ала қарау, іздеу, бетбелгілер мен жазбалар, тіл нұсқалары, басып шығару және PDF, оқу орны бойынша аналитика қосылды.
- ZH · 长文成为独立的学习材料：可在课程之外创建、放入文件夹、通过链接和二维码分配给员工，也可接入课程。新增了内容块、外观设置、读者视角预览、搜索、书签和笔记、语言版本、打印和 PDF，以及按学习位置统计的分析。

## PR 583–584 · Changed · Tests list and editor brought to the approved design

- RU · Список тестов и карточка вопроса приведены к утверждённому макету. Баллы вопроса из банка принадлежат тесту. Самостоятельный тест назначают администратор, автор и руководитель (своей команде), а также названные автором роли и сотрудники.
- EN · The test list and the question card follow the approved design. Points of a bank question belong to the test. A standalone test is assigned by an administrator, the author and a manager (to their own team), and by roles and employees the author names.
- KK · Тестер тізімі мен сұрақ карточкасы бекітілген макетке келтірілді. Банктегі сұрақтың балдары тестке тиесілі. Дербес тестті әкімші, автор және басшы (өз тобына), сондай-ақ автор атаған рөлдер мен қызметкерлер тағайындайды.
- ZH · 测验列表和题目卡片已按确认的设计调整。题库题目的分值归属于测验。独立测验由管理员、作者和经理（仅限本团队）分配，也可分配给作者指定的角色和员工。

## PR 508–521, 545, 572, 574, 580–582 · Added · Voice comments, folders and analytics dashboard

- RU · Комментарий в чек-листах можно надиктовать голосом или записать звуком. Появились папки курсов, заданий и материалов, сводный настраиваемый дашборд аналитики чек-листов и карта проверок. Добавлены подпись об авторстве и ссылка на установку приложения.
- EN · A checklist comment can be dictated by voice or recorded as audio. Folders for courses, assignments and materials, a configurable checklist analytics dashboard and a map of checks were added. An authorship note and a link to install the app were also added.
- KK · Чек-парақтағы пікірді дауыспен айтып жазуға немесе дыбыс ретінде жазып алуға болады. Курстар, тапсырмалар мен материалдар қалталары, чек-парақ аналитикасының бапталатын дашборды және тексерулер картасы қосылды. Сондай-ақ авторлық туралы белгі және қолданбаны орнату сілтемесі қосылды.
- ZH · 清单中的评论可以语音输入或录音。新增了课程、任务和资料文件夹，可配置的清单分析看板和检查地图。此外还新增了作者署名和应用安装链接。

## PR 575–579 · Changed · Folder access, themes and scale editor

- RU · Папка создаётся и настраивается одним окном во всех разделах: цвет и доступ для всех или для выбранных ролей и сотрудников. Тему можно выбрать из подписанного меню, есть контрастная тема для слабовидящих. Редактор оценочной шкалы стал нагляднее.
- EN · A folder is created and set up in one window in every section: color and access for everyone or for chosen roles and employees. The theme is chosen from a labelled menu and there is a high-contrast theme for low vision. The rating scale editor is clearer.
- KK · Қалта барлық бөлімде бір терезеде жасалады және бапталады: түсі және барлығына немесе таңдалған рөлдер мен қызметкерлерге қолжетімділік. Тақырыпты қол қойылған мәзірден таңдауға болады, көру қабілеті нашарларға арналған контрасты тақырып бар. Бағалау шкаласының редакторы айқындала түсті.
- ZH · 所有板块使用同一个窗口创建和设置文件夹：颜色，以及对所有人或指定角色、员工的访问权限。主题通过带文字的菜单选择，并提供面向低视力用户的高对比度主题。评分量表编辑器更清晰。

## PR 565–570, 573 · Changed · Unified modern look

- RU · У приложения один спокойный современный вид: единые цвета, шрифты, кнопки, таблицы и формы, меню и шапка страницы. Добавлена тёмная тема.
- EN · The app has one calm, modern look: shared colors, fonts, buttons, tables and forms, menu and page header. A dark theme was added.
- KK · Қолданба бір сабырлы заманауи түрге ие болды: ортақ түстер, қаріптер, батырмалар, кестелер мен формалар, мәзір және бет тақырыбы. Қараңғы тақырып қосылды.
- ZH · 应用拥有统一、沉稳的现代外观：统一的颜色、字体、按钮、表格和表单、菜单和页面标题。新增深色主题。

## PR 522–544, 571 · Added · Tests module

- RU · Тест стал самостоятельным модулем: папки, поиск и фильтры, редактор одной страницей со всеми типами вопросов, банк вопросов, ручная проверка ответов, прохождение без потери ответов, настраиваемая аналитика, выгрузки и отчёт по попытке сотрудника.
- EN · A test became a standalone module: folders, search and filters, a one-page editor with every question type, a question bank, manual answer review, taking a test without losing answers, configurable analytics, exports and a report on an employee's attempt.
- KK · Тест дербес модуль болды: қалталар, іздеу және сүзгілер, барлық сұрақ түрлері бар бір беттік редактор, сұрақтар банкі, жауаптарды қолмен тексеру, жауаптарды жоғалтпай тапсыру, бапталатын аналитика, экспорт және қызметкердің әрекеті бойынша есеп.
- ZH · 测验成为独立模块：文件夹、搜索和筛选、支持全部题型的单页编辑器、题库、人工批阅、作答不丢失、可配置的分析、导出，以及员工作答报告。

## PR 487–507 · Added · User accounts and sign-in

- RU · Пользователя приглашают по письму и он сам задаёт пароль; есть политика паролей, защита входа от подбора, журнал входов и устройств, архив, профиль, импорт из файла, массовые действия, настраиваемые поля, вход и активация по QR-коду и карточка сотрудника по сканированию бейджа.
- EN · Users are invited by email and set their own password. Added a password policy, brute-force protection for sign-in, a sign-in and device log, archive, profile, file import, bulk actions, custom fields, sign-in and activation by QR code, and an employee card opened by scanning a badge.
- KK · Пайдаланушыны хатпен шақырады, ол құпиясөзін өзі қояды. Құпиясөз саясаты, кіруді іріктеуден қорғау, кіру және құрылғылар журналы, мұрағат, профиль, файлдан импорт, жаппай әрекеттер, баптанатын өрістер, QR-код арқылы кіру және іске қосу, бейдж сканерлегенде қызметкер карточкасы қосылды.
- ZH · 通过邮件邀请用户，由用户自行设置密码。新增密码策略、登录防暴力破解、登录和设备记录、归档、个人资料、文件导入、批量操作、自定义字段、二维码登录与激活，以及扫描工牌打开员工卡片。

## PR 479–486 · Added · Custom roles and permission sets

- RU · Администратор создаёт собственные роли («Старший смены», «Аудитор участка», «Методист»), выбирает права из каталога с областью действия и назначает их сотрудникам. Права действуют для чек-листов, курсов, лонгридов, тестов и отчётов; пять встроенных ролей работают как раньше.
- EN · An administrator creates custom roles ("Shift lead", "Site auditor", "Methodologist"), picks rights from a catalog with a scope and assigns them to employees. The rights apply to checklists, courses, longreads, tests and reports; the five built-in roles work as before.
- KK · Әкімші жеке рөлдерді («Ауысым жетекшісі», «Учаске аудиторы», «Әдіскер») жасайды, құқықтарды қолдану аймағы бар каталогтан таңдайды және қызметкерлерге тағайындайды. Құқықтар чек-парақтарға, курстарға, лонгридтерге, тесттерге және есептерге қолданылады; бес кірістірілген рөл бұрынғыдай жұмыс істейді.
- ZH · 管理员可以创建自定义角色（如“班组长”“现场审核员”“教研人员”），从带适用范围的权限目录中选择权限并分配给员工。权限适用于清单、课程、长文、测验和报表；五个内置角色保持原样。

## PR 469–478 · Added · Course and user analytics, handing over a check, PWA for observers

- RU · Добавлена аналитика по курсам и по пользователям с выгрузкой в Excel. Проверку можно передать коллеге, а заполненный лист в предпросмотре открывается как отчёт. Наблюдатель может установить приложение как PWA.
- EN · Added analytics by course and by user with an Excel export. A check can be handed over to a colleague, and a filled-in sheet opens in preview as a report. An observer can install the app as a PWA.
- KK · Курстар мен пайдаланушылар бойынша Excel-ге экспортталатын аналитика қосылды. Тексеруді әріптеске тапсыруға болады, толтырылған парақ алдын ала қарауда есеп ретінде ашылады. Бақылаушы қолданбаны PWA ретінде орната алады.
- ZH · 新增按课程和按用户的分析，并可导出到 Excel。检查可以转交给同事，填写完成的清单在预览中以报告形式打开。观察员可以将应用安装为 PWA。

## PR 459–468 · Added · Checklist analytics tab and entry by link and QR code

- RU · На странице «Чек-листы» появилась вкладка «Аналитика»: по всем листам или по выбранным, с процентом выполнения, средним баллом и распределением ответов по уровням шкалы. В лист можно войти по ссылке и по QR-коду.
- EN · The "Checklists" page got an "Analytics" tab: for all sheets or selected ones, with completion rate, average score and answer distribution by scale level. A sheet can be opened by link and by QR code.
- KK · «Чек-парақтар» бетінде «Аналитика» қойындысы пайда болды: барлық парақтар немесе таңдалғандар бойынша, орындалу пайызымен, орташа баллмен және шкала деңгейлері бойынша жауаптар таралуымен. Параққа сілтеме және QR-код арқылы кіруге болады.
- ZH · “清单”页面新增“分析”标签：可查看全部或所选清单的完成率、平均分和按量表等级的答案分布。可通过链接和二维码进入清单。

## PR 418–458 · Changed · Checklist editor improvements

- RU · Редактор листа стал единообразным: блоки переставляются одинаково везде, текст выравнивается, изображения стоят на своём месте и скрываются галочкой, окно настроек блока соответствует макету. Ошибка сохранения называет поле и ведёт к нему; все выпадающие списки показывают подписи вариантов во всех браузерах.
- EN · The sheet editor became consistent: blocks are reordered the same way everywhere, text can be aligned, images sit in place and can be hidden with a checkbox, and the block settings window matches the approved design. A save error names the field and leads to it; all drop-down lists show option labels in every browser.
- KK · Парақ редакторы біркелкі болды: блоктар барлық жерде бірдей ауыстырылады, мәтінді туралауға болады, суреттер өз орнында тұрады және құсбелгімен жасырылады, блок баптауларының терезесі макетке сәйкес. Сақтау қатесі өрісті атап, соған апарады; барлық ашылмалы тізімдер әр браузерде нұсқа атауларын көрсетеді.
- ZH · 清单编辑器更加一致：各处模块的排序方式相同，文字可对齐，图片位置固定且可用复选框隐藏，模块设置窗口与确认的设计一致。保存出错时会指出具体字段并带您跳转；所有下拉列表在各浏览器中都显示选项名称。

## PR 393–417 · Changed · Checklist list, folders and library

- RU · Список чек-листов стал библиотекой папок и листов: путь сверху, кнопка «Создать» (папка, лист, из шаблона), выбор строк и массовые действия, вложенные папки до 5 уровней, кто и когда создал лист. Пороги, цвета, геолокацию и видимость обратной связи можно задать отдельно для каждого листа.
- EN · The checklist list became a library of folders and sheets: path on top, a "Create" button (folder, sheet, from template), row selection and bulk actions, nested folders up to 5 levels, who created a sheet and when. Thresholds, colors, geolocation and feedback visibility can be set per sheet.
- KK · Чек-парақтар тізімі қалталар мен парақтар кітапханасына айналды: жоғарыда жол, «Жасау» батырмасы (қалта, парақ, үлгіден), жолдарды таңдау және жаппай әрекеттер, 5 деңгейге дейін кірістірілген қалталар, парақты кім және қашан жасағаны. Шектерді, түстерді, геолокацияны және кері байланыс көрінуін әр параққа бөлек беруге болады.
- ZH · 清单列表变成了文件夹和清单的资料库：顶部显示路径，有“创建”按钮（文件夹、清单、从模板），可选择行并批量操作，文件夹最多嵌套 5 层，显示清单的创建人和时间。阈值、颜色、地理位置和反馈可见性可按清单单独设置。

## PR 381–392 · Added · Longread as a lesson type

- RU · В курсе можно создать урок типа «лонгрид»: главы, форматированный текст, таблицы, вкладки и аккордеон, изображения, аудио и видео, семь типов заданий и кнопки «Продолжить». Урок публикуется неизменяемой версией, а прогресс и результат ученика сохраняются на сервере и попадают в отчёты.
- EN · A course can have a "longread" lesson: chapters, formatted text, tables, tabs and accordion, images, audio and video, seven task types and "Continue" buttons. The lesson is published as an unchangeable version, and a learner's progress and result are stored on the server and appear in reports.
- KK · Курста «лонгрид» түріндегі сабақ жасауға болады: тараулар, пішімделген мәтін, кестелер, қойындылар мен аккордеон, суреттер, аудио және бейне, тапсырманың жеті түрі және «Жалғастыру» батырмалары. Сабақ өзгермейтін нұсқа ретінде жарияланады, оқушының прогресі мен нәтижесі серверде сақталып, есептерге түседі.
- ZH · 课程中可以创建“长文”类型的课时：章节、格式化文本、表格、标签页和折叠面板、图片、音频和视频、七种题型以及“继续”按钮。课时以不可更改的版本发布，学员的进度和结果保存在服务器并进入报表。

## PR 368–380 · Added · Checklist reports and settings in line with the reference

- RU · Подробный отчёт по сессии стал полным: экран, PDF и сводный XLSX, сводка нескольких наблюдений одного листа, предпросмотр листа как страница наблюдателя. Настройки листа собраны в один блок, используемую оценочную шкалу можно редактировать, цвета подсветки настраиваются, в аналитике видны самостоятельные прохождения.
- EN · The detailed session report is now complete: a screen, a PDF and a summary XLSX, a summary of several observations of one sheet, and a sheet preview as the observer page. Sheet settings are in one block, a scale in use can be edited, highlight colors are configurable, and analytics shows self-guided runs.
- KK · Сессия бойынша толық есеп толық болды: экран, PDF және жиынтық XLSX, бір парақтың бірнеше бақылауының жиынтығы, парақты бақылаушы беті ретінде алдын ала қарау. Парақ баптаулары бір блокқа жиналды, қолданыстағы бағалау шкаласын өңдеуге болады, ерекшелеу түстері бапталады, аналитикада өз бетінше өтулер көрінеді.
- ZH · 详细的场次报告已完整：包含页面、PDF 和汇总 XLSX，同一清单多次观察的汇总，以及按观察员页面预览清单。清单设置合并为一个区块，使用中的评分量表可以编辑，高亮颜色可配置，分析中可看到自主完成的记录。

## PR 359–367 · Changed · Checklist rights by role

- RU · Права ролей в чек-листах приведены к таблице владельца, и код сверяется с ней автоматически. Наставник и инструктор получили сессии, руководитель и наставник проводят сессию и видят геопозицию, аналитика и выгрузки зависят от роли. Добавлены импорт списка сотрудников, настройки доступа, права при свободном прохождении, удаление результатов и шаблонов.
- EN · Roles' rights in checklists follow the owner's table, and the code is checked against it automatically. Mentors and instructors got sessions, a manager and a mentor conduct a session and see geolocation, and analytics and exports depend on the role. Added employee list import, access settings, rights for free-access runs, and deletion of results and templates.
- KK · Чек-парақтардағы рөл құқықтары иесінің кестесіне келтірілді, код онымен автоматты түрде салыстырылады. Тәлімгер мен нұсқаушы сессияларға қол жеткізді, басшы мен тәлімгер сессия өткізіп, геопозицияны көреді, аналитика мен экспорт рөлге байланысты. Қызметкерлер тізімін импорттау, қолжетімділік баптаулары, еркін өту құқықтары, нәтижелер мен үлгілерді жою қосылды.
- ZH · 清单中各角色的权限已按所有者的权限表调整，代码会自动与该表核对。导师和培训师可使用场次，经理和导师可开展场次并查看地理位置，分析和导出取决于角色。新增员工名单导入、访问设置、自由完成的权限，以及结果和模板的删除。

## PR 343–358 · Added · Observation sessions: scale editor, notices and modes

- RU · Редактор уровней оценочной шкалы и шкала по умолчанию, уведомления об изменениях сессии, блокировка и удаление наблюдателя, обзор листа и «Скрыть отвеченное» при проведении, лимиты фото-подтверждения, порог «низкого» результата. Наблюдателем может быть любой пользователь, лист работает по назначению или в свободном режиме, добавлен отчёт по руководителям и баллы по шкале критерия.
- EN · A scale level editor and a default scale, notices about session changes, blocking and removing an observer, sheet overview and "Hide answered" during a session, photo size limits, and a "low" result threshold. Any user can be an observer, a sheet works by assignment or in free mode, and a report by managers and scale-based criterion scores were added.
- KK · Бағалау шкаласы деңгейлерінің редакторы және әдепкі шкала, сессия өзгерістері туралы хабарлар, бақылаушыны бұғаттау және жою, өткізу кезінде парақ шолуы және «Жауап берілгенді жасыру», фото-растау шектеулері, «төмен» нәтиже шегі. Бақылаушы кез келген пайдаланушы бола алады, парақ тағайындау бойынша немесе еркін режимде жұмыс істейді, басшылар бойынша есеп және критерий шкаласы бойынша балдар қосылды.
- ZH · 新增评分量表等级编辑器和默认量表、场次变更通知、观察员的封禁与移除、进行中的清单总览和“隐藏已答”、照片大小限制，以及“偏低”结果阈值。任何用户都可担任观察员，清单可按指派或自由模式使用，并新增按经理的报告和按量表的评分。

## PR 324–342 · Changed · Observation sessions: simpler scenarios and templates

- RU · Исправлен невидимый текст в сессиях на телефоне. Список сессий получил фильтры и действия, мастер «Новая сессия» выбирает участников, у сессий есть индивидуальное расписание, редактирование и удаление. Дашборд руководителя показывает подразделения, есть выбор формулы пересчёта, экспорт отчётов, шаблоны листов, подсказки и пустые состояния. Добавлена поддержка Redis и отправки почты.
- EN · Fixed invisible text in sessions on a phone. The session list got filters and actions, the "New session" wizard picks participants, sessions have an individual schedule, editing and deletion. The manager dashboard shows departments, and there is a choice of recalculation formula, report export, sheet templates, hints and empty states. Support for Redis and email sending was added.
- KK · Телефондағы сессиялардағы көрінбейтін мәтін түзетілді. Сессиялар тізімі сүзгілер мен әрекеттерге ие болды, «Жаңа сессия» шебері қатысушыларды таңдайды, сессияларда жеке кесте, өңдеу және жою бар. Басшы дашборды бөлімшелерді көрсетеді, қайта есептеу формуласын таңдау, есептерді экспорттау, парақ үлгілері, кеңестер және бос күйлер бар. Redis пен пошта жіберуге қолдау қосылды.
- ZH · 修复了手机上场次内文字不可见的问题。场次列表增加筛选和操作，“新建场次”向导可选择参与者，场次支持个人日程、编辑和删除。经理看板显示各部门，并提供重新计算公式选择、报告导出、清单模板、提示和空状态。新增对 Redis 和邮件发送的支持。

## PR 309–323 · Changed · New look of the application and organization structure

- RU · Приложение получило новый каркас: боковое меню и верхняя панель, таблицы на телефоне на всех экранах. Страницы оргструктуры (должности, требования, группы, дерево подразделений, импорт и история) и чек-листов (конструктор, сессии, «Мои сессии», дашборд руководителя, отчёт по сессии) обновлены; разделы оргструктуры показывают счётчики.
- EN · The app got a new frame: a side menu and top bar, and tables that work on a phone on every screen. The organization structure pages (positions, requirements, groups, department tree, import and history) and the checklist pages (builder, sessions, "My sessions", manager dashboard, session report) were redone; organization sections show counters.
- KK · Қолданба жаңа каркас алды: бүйір мәзірі мен жоғарғы панель, барлық экрандарда телефонда жұмыс істейтін кестелер. Ұйымдық құрылым беттері (лауазымдар, талаптар, топтар, бөлімшелер ағашы, импорт және тарих) мен чек-парақ беттері (конструктор, сессиялар, «Менің сессияларым», басшы дашборды, сессия есебі) жаңартылды; ұйымдық құрылым бөлімдері есептегіштерді көрсетеді.
- ZH · 应用有了新的框架：侧边菜单和顶部栏，所有页面的表格都能在手机上使用。组织结构页面（职位、要求、小组、部门树、导入和历史）和清单页面（构建器、场次、“我的场次”、经理看板、场次报告）已更新；组织结构各部分显示计数。

## PR 285–308 · Added · Workplace training sessions in checklists

- RU · В чек-листах появился режим «сессия наблюдения на рабочем месте»: наблюдатель проводит сессию по листу с критериями, пропуском, баллами, фото и геопозицией, сотрудник видит «Мои обучающие сессии», руководитель — аналитику, администратор — отчёт с аудируемым пересчётом. Есть оценочные шкалы, напоминания и уведомления, переназначение наблюдателя, защита от одновременных правок, часовые пояса, хранение и аудит данных.
- EN · Checklists got a "workplace observation session" mode: an observer runs a session on a sheet with criteria, skipping, scores, photos and geolocation, an employee sees "My training sessions", a manager sees analytics and an administrator gets a report with an auditable recalculation. There are rating scales, reminders and notices, observer reassignment, protection against simultaneous edits, time zones, and data retention and audit.
- KK · Чек-парақтарда «жұмыс орнындағы бақылау сессиясы» режимі пайда болды: бақылаушы критерийлері, өткізіп жіберу, балдары, фотосы және геопозициясы бар парақ бойынша сессия өткізеді, қызметкер «Менің оқу сессияларымды» көреді, басшы аналитиканы, әкімші аудитті қайта есептеуі бар есепті көреді. Бағалау шкалалары, еске салулар мен хабарлар, бақылаушыны ауыстыру, бір мезгілде өңдеуден қорғау, уақыт белдеулері, деректерді сақтау және аудит бар.
- ZH · 清单新增“工作现场观察场次”模式：观察员按含评分项、跳过、分数、照片和地理位置的清单开展场次，员工可查看“我的培训场次”，经理查看分析，管理员获得可审计重算的报告。包含评分量表、提醒和通知、更换观察员、防止同时编辑、时区，以及数据保留和审计。

## PR 266–284 · Added · Organization structure

- RU · Появилась организационная структура: дерево подразделений с безопасным переносом, история переводов сотрудников, руководители подразделений с наследованием, должности и требования по должностям, линии подчинения, численность и отчёты по подразделениям. Есть импорт, история изменений и идентификаторы для будущей связи с кадровыми системами. Закрыта возможность повысить права через группу руководителей.
- EN · The organization structure appeared: a department tree with safe moves, a history of employee transfers, department managers with inheritance, positions and requirements by position, reporting lines, headcount and reports by department. There are import, change history and identifiers for a future link with HR systems. A way to raise rights through a manager group was closed.
- KK · Ұйымдық құрылым пайда болды: қауіпсіз көшірілетін бөлімшелер ағашы, қызметкерлерді ауыстыру тарихы, мұрагерлікпен бөлімше басшылары, лауазымдар және лауазымдар бойынша талаптар, бағынысты желілер, штат саны және бөлімшелер бойынша есептер. Импорт, өзгерістер тарихы және кадр жүйелерімен болашақ байланысқа арналған идентификаторлар бар. Басшылар тобы арқылы құқықты арттыру мүмкіндігі жабылды.
- ZH · 新增组织结构：可安全调整的部门树、员工调动历史、可继承的部门负责人、职位及按职位的要求、汇报关系、人数和按部门的报表。支持导入、变更历史，以及为将来对接人事系统准备的标识。堵住了通过负责人组提升权限的漏洞。

## PR 239–265 · Added · Learner and manager workspaces, notifications, audit log

- RU · У обучающегося появились приоритет «следующего действия» на дашборде, мобильная навигация, экран сброса пароля, центр уведомлений и профиль с настройками. У руководителя есть отчёты и напоминания о просроченных назначениях, у администратора корректные показатели дашборда и журнал аудита. Проверены производительность, доступность и добавлены снимки экрана для сравнения.
- EN · A learner got a "next action" priority on the dashboard, mobile navigation, a password reset screen, a notification center and a profile with settings. A manager got reports and reminders about overdue assignments, and an administrator got correct dashboard figures and an audit log. Performance and accessibility were verified and screenshot baselines were added for comparison.
- KK · Оқушыда дашбордта «келесі әрекет» басымдығы, мобильді навигация, құпиясөзді қалпына келтіру экраны, хабарлар орталығы және баптаулары бар профиль пайда болды. Басшыда есептер мен мерзімі өткен тағайындаулар туралы еске салулар, әкімшіде дашбордтың дұрыс көрсеткіштері мен аудит журналы бар. Өнімділік пен қолжетімділік тексерілді, салыстыруға арналған экран суреттері қосылды.
- ZH · 学员的看板新增“下一步操作”优先提示、移动端导航、重置密码页面、通知中心以及带设置的个人资料。经理获得报表和逾期指派提醒，管理员获得准确的看板指标和审计日志。已验证性能和无障碍，并新增用于对比的截图基线。

## PR 217–238 · Fixed · Checklist correctness, security and quality gates

- RU · Исправлены расчёт завершения чек-листа, версии назначений, просмотр фото, сроки, массовое назначение и аналитика проверки; устранена гонка в прогрессе курса. Усилены ограничение запросов и работа без Redis, проверки зависимостей, очистка загрузок и миграции перед выкладкой. Ошибки API получили коды и переводятся, названия на четырёх языках сверяются, а ветка `main` защищена обязательными проверками.
- EN · Fixed checklist completion calculation, assignment versions, photo review, deadlines, bulk assignment and review analytics; a race in course progress was removed. Request limiting and behavior without Redis, dependency checks, upload cleanup and pre-deploy migration checks were strengthened. API errors got codes and are translated, texts in four languages are cross-checked, and the `main` branch is protected by required checks.
- KK · Чек-парақты аяқтауды есептеу, тағайындау нұсқалары, фото қарау, мерзімдер, жаппай тағайындау және тексеру аналитикасы түзетілді; курс прогресіндегі жарыс жойылды. Сұрауларды шектеу және Redis-сіз жұмыс, тәуелділік тексерулері, жүктемелерді тазалау және шығарар алдындағы миграциялар күшейтілді. API қателері коды бар және аударылады, төрт тілдегі мәтіндер салыстырылады, `main` тармағы міндетті тексерулермен қорғалған.
- ZH · 修复了清单完成度计算、指派版本、照片审核、截止时间、批量指派和审核分析；消除了课程进度中的竞态。加强了请求限流和无 Redis 时的行为、依赖检查、上传清理以及发布前的迁移检查。API 错误带有错误码并可翻译，四种语言的文案会相互校验，`main` 分支由必需检查保护。

## PR 166–216 · Added · Admin screens, security, background jobs and operations

- RU · Готовы экраны администратора для пользователей, курсов, уроков и материалов, рабочие места руководителя и преподавателя. Усилена безопасность: единая матрица прав, проверка доступа между организациями, защита входа от подбора, CSP и HSTS, хранилище файлов по организациям с карантином и проверкой на вирусы, загрузка больших файлов частями. Добавлены фоновые задачи, надёжная отправка событий, метрики и трассировка, цели и оповещения, резервное копирование и порядок действий при сбоях, браузерные тесты и проверка на разных экранах.
- EN · Admin screens for users, courses, lessons and materials are ready, as are workspaces for managers and instructors. Security was strengthened: one rights matrix, cross-organization access checks, brute-force protection, CSP and HSTS, per-organization file storage with quarantine and malware scanning, and chunked upload of large files. Background jobs, reliable event delivery, metrics and tracing, objectives and alerts, backup and incident procedures, browser tests and a multi-screen check were added.
- KK · Пайдаланушылар, курстар, сабақтар және материалдар үшін әкімші экрандары, басшы мен оқытушының жұмыс орындары дайын. Қауіпсіздік күшейтілді: бірыңғай құқықтар матрицасы, ұйымдар арасындағы қолжетімділікті тексеру, кіруді іріктеуден қорғау, CSP және HSTS, ұйымдар бойынша карантині мен вирус тексерісі бар файл қоймасы, үлкен файлдарды бөліктеп жүктеу. Фондық тапсырмалар, оқиғаларды сенімді жіберу, метрикалар мен трассировка, мақсаттар мен ескертулер, сақтық көшірме және апат кезіндегі тәртіп, браузерлік тесттер және әртүрлі экрандарда тексеру қосылды.
- ZH · 用户、课程、课时和资料的管理员页面，以及经理和培训师的工作区已就绪。安全性得到加强：统一的权限矩阵、跨组织访问检查、防暴力破解、CSP 和 HSTS、按组织隔离并带隔离区和病毒扫描的文件存储，以及大文件分片上传。新增后台任务、可靠的事件投递、指标与链路追踪、目标与告警、备份与故障处理流程、浏览器测试和多屏幕检查。

## PR 118–165 · Added · Production readiness, interface in four languages and design system

- RU · Подготовка к боевой работе: сессии и обновление входа, отзыв токенов, ограничение запросов через Redis, проверка загрузок на вирусы, наблюдаемость, резервное копирование с проверкой восстановления, сброс пароля. Интерфейс на русском, английском, казахском и китайском, рабочие места руководителя и преподавателя, тема организации, PDF сертификата, отчёты и аналитика, мобильное меню администратора, доступность, SEO и единая дизайн-система с новым видом экранов администратора и обучающегося.
- EN · Preparing for production: sessions and sign-in refresh, token revocation, Redis request limiting, malware scanning of uploads, observability, backups with restore verification, password reset. An interface in Russian, English, Kazakh and Chinese, manager and instructor workspaces, an organization theme, certificate PDF, reports and analytics, an admin mobile menu, accessibility, SEO and a single design system with a new look for admin and learner screens.
- KK · Өндірістік жұмысқа дайындық: сессиялар мен кіруді жаңарту, токендерді қайтарып алу, Redis арқылы сұрауларды шектеу, жүктемелерді вирусқа тексеру, бақылау, қалпына келтіруді тексеретін сақтық көшірме, құпиясөзді қалпына келтіру. Орыс, ағылшын, қазақ және қытай тіліндегі интерфейс, басшы мен оқытушының жұмыс орындары, ұйым тақырыбы, сертификат PDF, есептер мен аналитика, әкімшінің мобильді мәзірі, қолжетімділік, SEO және әкімші мен оқушы экрандарының жаңа түрі бар бірыңғай дизайн-жүйе.
- ZH · 为正式上线做准备：会话与登录刷新、令牌撤销、基于 Redis 的请求限流、上传文件病毒扫描、可观测性、带恢复验证的备份、重置密码。提供俄语、英语、哈萨克语和中文界面，经理和培训师工作区，组织主题，证书 PDF，报表与分析，管理员移动端菜单，无障碍，SEO，以及统一的设计系统和管理员与学员页面的新外观。

## PR 84–117 · Added · Deployment, admin management, file storage and staging

- RU · Приложение собирается в образы и выкладывается на Railway. Администратор управляет пользователями, курсами, уроками, материалами, назначениями и конструктором тестов. Файлы хранятся в S3-совместимом хранилище, есть сквозной сценарий обучающегося, проверки зависимостей, секретов и кода в CI, усиленная защита загрузок, тестовая среда с проверкой миграций и данных.
- EN · The app is built into images and deployed on Railway. An administrator manages users, courses, lessons, materials, assignments and the test builder. Files are kept in S3-compatible storage; there is an end-to-end learner flow, dependency, secret and code checks in CI, stronger upload protection, and a staging environment with migration and data verification.
- KK · Қолданба образдарға жиналып, Railway-ге шығарылады. Әкімші пайдаланушыларды, курстарды, сабақтарды, материалдарды, тағайындауларды және тест конструкторын басқарады. Файлдар S3-үйлесімді қоймада сақталады, оқушының толық сценарийі, CI-да тәуелділіктерді, құпияларды және кодты тексеру, жүктемелерді күшейтілген қорғау, миграциялар мен деректер тексерілетін сынақ ортасы бар.
- ZH · 应用被构建为镜像并部署到 Railway。管理员可管理用户、课程、课时、资料、指派和测验构建器。文件保存在兼容 S3 的存储中，具备学员完整流程，CI 中有依赖、密钥和代码检查，上传保护得到加强，并有验证迁移和数据的预发布环境。

## PR 49–83 · Changed · First working version: sign-in, interface and API polish

- RU · Первая рабочая версия приведена в порядок: вход через cookie, маршруты и меню по ролям, понятные названия вместо технических идентификаторов, единый формат ответов и ошибок API, разбор запросов клиента по областям, сквозные тесты основного сценария, описание API (OpenAPI), усиленные проверки в CI, правила миграций, резервных копий и обновлений, набор для страниц администратора.
- EN · The first working version was tidied up: cookie sign-in, routes and menus by role, clear names instead of technical identifiers, one format of API responses and errors, client requests split by area, end-to-end tests of the main flow, API description (OpenAPI), stronger CI checks, rules for migrations, backups and updates, and a toolkit for admin pages.
- KK · Алғашқы жұмыс нұсқасы ретке келтірілді: cookie арқылы кіру, рөлдер бойынша маршруттар мен мәзір, техникалық идентификаторлардың орнына түсінікті атаулар, API жауаптары мен қателерінің бірыңғай пішімі, клиент сұрауларын салалар бойынша бөлу, негізгі сценарийдің толық тесттері, API сипаттамасы (OpenAPI), CI-дағы күшейтілген тексерулер, миграциялар, сақтық көшірмелер мен жаңартулар ережелері, әкімші беттеріне арналған құралдар жинағы.
- ZH · 首个可用版本得到整理：基于 cookie 的登录、按角色的路由和菜单、用易懂名称取代技术标识、统一的 API 响应与错误格式、按领域拆分客户端请求、主流程端到端测试、API 描述（OpenAPI）、更严格的 CI 检查、迁移、备份和更新规则，以及管理员页面工具集。

## PR 1–48 · Added · Application foundation

- RU · Заложена основа приложения: монорепозиторий с проверками в CI, API на NestJS и веб-приложение на React с переводами интерфейса, база данных. Работают организации, пользователи и роли с проверкой прав, вход, группы, курсы, уроки и материалы, назначения, прогресс и тесты, сертификаты, массовое создание и импорт пользователей из CSV, регистрация организации с первым администратором, демо-данные.
- EN · The application foundation was laid: a monorepo with CI checks, an API on NestJS and a React web app with interface translations, and a database. Organizations, users and roles with rights checks, sign-in, groups, courses, lessons and materials, assignments, progress and tests, certificates, bulk creation and CSV import of users, organization registration with a first administrator, and demo data work.
- KK · Қолданбаның негізі қаланды: CI тексерулері бар монорепозиторий, NestJS-тегі API және интерфейс аудармалары бар React веб-қолданбасы, дерекқор. Құқықтары тексерілетін ұйымдар, пайдаланушылар мен рөлдер, кіру, топтар, курстар, сабақтар мен материалдар, тағайындаулар, прогресс пен тесттер, сертификаттар, пайдаланушыларды жаппай жасау және CSV-ден импорттау, алғашқы әкімші бар ұйымды тіркеу, демо-деректер жұмыс істейді.
- ZH · 搭建了应用的基础：带 CI 检查的单体仓库、基于 NestJS 的 API、支持界面翻译的 React 网页应用以及数据库。已实现组织、用户和带权限检查的角色，登录，小组，课程、课时和资料，指派、进度和测验，证书，批量创建及 CSV 导入用户，带首位管理员的组织注册，以及演示数据。
