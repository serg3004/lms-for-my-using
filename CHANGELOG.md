# Changelog

Entries go newest first. Every entry is one heading and four lines, one per language.

    ## PR <number or range> · <Added | Changed | Fixed | Security> · <title>

    - RU · ...
    - EN · ...
    - KK · ...
    - ZH · ...

The text says what is new for the user and, when needed, what an administrator should check. It never contains personal data, keys or links with tokens. The format is checked by `scripts/changelog.test.mjs`; administrators read the same file on the "What's new" page of the app.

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

## PR 546–596 · Added · Longread as a standalone material

- RU · Лонгрид стал самостоятельным материалом: его создают вне курса, раскладывают по папкам, назначают сотрудникам по ссылке и QR-коду, подключают в курсы. Добавлены новые блоки, оформление, предпросмотр как читатель, поиск, закладки и заметки, языковые версии, печать и PDF, аналитика по месту прохождения.
- EN · A longread became a standalone material: it is created outside a course, kept in folders, assigned to employees by link and QR code and attached to courses. New blocks, theming, preview as a reader, search, bookmarks and notes, language versions, print and PDF, and analytics by place of study were added.
- KK · Лонгрид дербес материалға айналды: оны курстан тыс жасайды, қалталарға салады, қызметкерлерге сілтеме және QR-код арқылы тағайындайды, курстарға қосады. Жаңа блоктар, безендіру, оқырман ретінде алдын ала қарау, іздеу, бетбелгілер мен жазбалар, тіл нұсқалары, басып шығару және PDF, оқу орны бойынша аналитика қосылды.
- ZH · 长文成为独立的学习材料：可在课程之外创建、放入文件夹、通过链接和二维码分配给员工，也可接入课程。新增了内容块、外观设置、读者视角预览、搜索、书签和笔记、语言版本、打印和 PDF，以及按学习位置统计的分析。

## PR 522–544, 571 · Added · Tests module

- RU · Тест стал самостоятельным модулем: папки, поиск и фильтры, редактор одной страницей со всеми типами вопросов, банк вопросов, ручная проверка ответов, прохождение без потери ответов, настраиваемая аналитика, выгрузки и отчёт по попытке сотрудника.
- EN · A test became a standalone module: folders, search and filters, a one-page editor with every question type, a question bank, manual answer review, taking a test without losing answers, configurable analytics, exports and a report on an employee's attempt.
- KK · Тест дербес модуль болды: қалталар, іздеу және сүзгілер, барлық сұрақ түрлері бар бір беттік редактор, сұрақтар банкі, жауаптарды қолмен тексеру, жауаптарды жоғалтпай тапсыру, бапталатын аналитика, экспорт және қызметкердің әрекеті бойынша есеп.
- ZH · 测验成为独立模块：文件夹、搜索和筛选、支持全部题型的单页编辑器、题库、人工批阅、作答不丢失、可配置的分析、导出，以及员工作答报告。

## PR 508–521 · Added · Voice comments, folders and analytics dashboard

- RU · Комментарий в чек-листах можно надиктовать голосом или записать звуком. Появились папки курсов, заданий и материалов, сводный настраиваемый дашборд аналитики чек-листов и карта проверок.
- EN · A checklist comment can be dictated by voice or recorded as audio. Folders for courses, assignments and materials, a configurable checklist analytics dashboard and a map of checks were added.
- KK · Чек-парақтағы пікірді дауыспен айтып жазуға немесе дыбыс ретінде жазып алуға болады. Курстар, тапсырмалар мен материалдар қалталары, чек-парақ аналитикасының бапталатын дашборды және тексерулер картасы қосылды.
- ZH · 清单中的评论可以语音输入或录音。新增了课程、任务和资料文件夹，可配置的清单分析看板和检查地图。

## PR 487–507 · Added · User accounts and sign-in

- RU · Пользователя приглашают по письму и он сам задаёт пароль; есть политика паролей, защита входа от подбора, журнал входов и устройств, архив, профиль, импорт из файла, массовые действия, настраиваемые поля, вход и активация по QR-коду и карточка сотрудника по сканированию бейджа.
- EN · Users are invited by email and set their own password. Added a password policy, brute-force protection for sign-in, a sign-in and device log, archive, profile, file import, bulk actions, custom fields, sign-in and activation by QR code, and an employee card opened by scanning a badge.
- KK · Пайдаланушыны хатпен шақырады, ол құпиясөзін өзі қояды. Құпиясөз саясаты, кіруді іріктеуден қорғау, кіру және құрылғылар журналы, мұрағат, профиль, файлдан импорт, жаппай әрекеттер, баптанатын өрістер, QR-код арқылы кіру және іске қосу, бейдж сканерлегенде қызметкер карточкасы қосылды.
- ZH · 通过邮件邀请用户，由用户自行设置密码。新增密码策略、登录防暴力破解、登录和设备记录、归档、个人资料、文件导入、批量操作、自定义字段、二维码登录与激活，以及扫描工牌打开员工卡片。

## PR 565–573 · Changed · Unified modern look

- RU · У приложения один спокойный современный вид: единые цвета, шрифты, кнопки, таблицы и формы, меню и шапка страницы. Добавлена тёмная тема.
- EN · The app has one calm, modern look: shared colors, fonts, buttons, tables and forms, menu and page header. A dark theme was added.
- KK · Қолданба бір сабырлы заманауи түрге ие болды: ортақ түстер, қаріптер, батырмалар, кестелер мен формалар, мәзір және бет тақырыбы. Қараңғы тақырып қосылды.
- ZH · 应用拥有统一、沉稳的现代外观：统一的颜色、字体、按钮、表格和表单、菜单和页面标题。新增深色主题。

## PR 575–579 · Changed · Folder access, themes and scale editor

- RU · Папка создаётся и настраивается одним окном во всех разделах: цвет и доступ для всех или для выбранных ролей и сотрудников. Тему можно выбрать из подписанного меню, есть контрастная тема для слабовидящих. Редактор оценочной шкалы стал нагляднее.
- EN · A folder is created and set up in one window in every section: color and access for everyone or for chosen roles and employees. The theme is chosen from a labelled menu and there is a high-contrast theme for low vision. The rating scale editor is clearer.
- KK · Қалта барлық бөлімде бір терезеде жасалады және бапталады: түсі және барлығына немесе таңдалған рөлдер мен қызметкерлерге қолжетімділік. Тақырыпты қол қойылған мәзірден таңдауға болады, көру қабілеті нашарларға арналған контрасты тақырып бар. Бағалау шкаласының редакторы айқындала түсті.
- ZH · 所有板块使用同一个窗口创建和设置文件夹：颜色，以及对所有人或指定角色、员工的访问权限。主题通过带文字的菜单选择，并提供面向低视力用户的高对比度主题。评分量表编辑器更清晰。

## PR 583–584 · Changed · Tests list and editor brought to the approved design

- RU · Список тестов и карточка вопроса приведены к утверждённому макету. Баллы вопроса из банка принадлежат тесту. Самостоятельный тест назначают администратор, автор и руководитель (своей команде), а также названные автором роли и сотрудники.
- EN · The test list and the question card follow the approved design. Points of a bank question belong to the test. A standalone test is assigned by an administrator, the author and a manager (to their own team), and by roles and employees the author names.
- KK · Тестер тізімі мен сұрақ карточкасы бекітілген макетке келтірілді. Банктегі сұрақтың балдары тестке тиесілі. Дербес тестті әкімші, автор және басшы (өз тобына), сондай-ақ автор атаған рөлдер мен қызметкерлер тағайындайды.
- ZH · 测验列表和题目卡片已按确认的设计调整。题库题目的分值归属于测验。独立测验由管理员、作者和经理（仅限本团队）分配，也可分配给作者指定的角色和员工。
