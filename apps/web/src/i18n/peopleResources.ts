/** Stage 28.4 «Люди»: texts of the users list, the windows of a person, the employee card, the team and the badge page. */
const en = {
  nav: { employeeCard: 'Employee card', team: 'My team', badge: 'Badge and QR' },
  manageEyebrow: 'Management',
  person: { label: 'User' },
  views: {
    label: 'Saved views:', none: 'none yet', save: 'Save current view', windowTitle: 'Save view', windowText: 'We will remember the search and filters of «{{section}}» so you can return to them in one tap.',
    name: 'Name', namePlaceholder: 'For example, Overdue in Almaty', nameRequired: 'Give the view a name.',
  },
  users: {
    eyebrow: 'People', subtitle: 'Employees, roles and access. {{count}} people in the system.', export: 'Export', import: 'Import', add: 'Add user',
    tabUsers: 'Users', tabInvitations: 'Invitations', tabsLabel: 'Sections of the list', pagination: 'User list pages', prev: '← Back', next: 'Forward →', selectRow: 'Select {{name}}', selectAll: 'Select everyone on the page',
    kpiAll: 'Total', kpiActive: 'Active', kpiInvited: 'Waiting to sign in', kpiOff: 'Disabled',
    searchPlaceholder: 'Name, email or position', allRoles: 'All roles', allDepartments: 'All departments', allGroups: 'All groups', groupLabel: 'Group', resetFilters: 'Reset',
    colDepartment: 'Department', colUser: 'User', colLogin: 'Sign-in', change: 'Edit', openCard: 'Open the card',
  },
  user: {
    createTitle: 'Add user', editTitle: 'Edit user', email: 'Email', roleInSystem: 'Role in the system', invite: 'Send an invitation by email', sectionMore: 'More', more: 'More', groups: 'Groups', add: 'Add', phLast: 'Ivanova', phFirst: 'Maria', phEmail: 'name@company.example', phPosition: 'Sales consultant', noPosition: '— No position —', unknownPosition: '{{title}} (not in the catalog)', positionNeedsDepartment: 'Choose a department: without it position courses are not assigned.', sectionRole: 'Role and access',
    roleHint: { admin: 'Full access to everything', manager: 'Sees the results of their team', instructor: 'Leads courses and reviews work', mentor: 'Guides newcomers', learner: 'Takes the assigned training' },
  },
  export: {
    title: 'Export users', text: 'The button below downloads an Excel file; here the table is shown as text: {{rows}}. Copy and paste it into Excel or Google Sheets. The current filters are applied.', rows_one: '{{count}} row', rows_few: '{{count}} rows', rows_many: '{{count}} rows', rows_other: '{{count}} rows', loading: 'Preparing the list…', area: 'Table in CSV format', excel: 'Download Excel', copy: 'Copy', copied: 'Copied',
    h: { lastName: 'Last name', firstName: 'First name', email: 'Email', role: 'Role', department: 'Department', position: 'Position', status: 'Status', lastLogin: 'Last sign-in' },
  },
  import: {
    note: { position_unknown: 'No such position in the catalog: its courses will not be assigned.', position_without_department: 'No department: position courses will not be assigned.' }, noteLines: 'Lines: {{lines}}.',
    title: 'Import users', text: 'Paste rows from Excel or a CSV file. Columns: <b>Last name; First name; Email; Role; Department; Position</b> (the position may be left out). Everyone loaded gets an invitation by email.', data: 'Data',
    placeholder: 'Ivanov;Peter;petr@company.example;Learner;Call centre', sample: 'Ivanov;Peter;petr@company.example;Learner;Call centre\nPetrova;Anna;anna@company.example;Manager;Sales', pasteSample: 'Paste an example', chooseFile: 'Choose a CSV file',
    load: 'Load', empty: 'No data to check yet.', rows: 'Rows', ready: 'Ready to load', withErrors: 'With errors', person: 'User', check: 'Check', created: 'Created', done: 'Done', list: 'List', listLabel: 'List of people',
    pagePlaceholder: 'Ivanov;Peter;petr@company.example;Learner;Cashier;Sales', pageHint: 'Press “Check” and the result appears here.', pageSample: 'Ivanov;Peter;petr@company.example;Learner;Cashier;Sales\nPetrova;Anna;anna@company.example;Manager;Senior cashier;Sales',
    resultTitle: 'Check result', pageSubtitle: 'Paste a list: last name; first name; email; role; position; department. We check it before the import.', fromFile: 'Load from a file',
  },
  card: {
    subtitle: 'Everything about a person on one screen: data, courses, results and history.', assign: 'Assign a course', badge: 'Badge and QR', loading: 'Loading the card…', error: 'Could not load the card of this person.', noPlace: 'No position or department',
    kpiLabel: 'Numbers of the person', kpiAssigned: 'Courses assigned', kpiDone: 'Completed', kpiOverdue: 'Overdue', kpiScore: 'Average score',
    courses: 'Courses', noCourses: 'No courses assigned yet.', history: 'History', noHistory: 'Nothing has happened yet.', due: 'Due {{date}}',
    status: { assigned: 'Assigned', progress: 'In progress', done: 'Completed', overdue: 'Overdue', cancelled: 'Cancelled' },
    event: { assigned: 'Course «{{title}}» assigned', completed: 'Course «{{title}}» completed', certificate: 'Certificate for «{{title}}»', test: 'Test «{{title}}»: {{score}}%' },
  },
  assign: {
    title: 'Assign a course', text: 'The course will be assigned to {{name}}.', course: 'Course', choose: 'Choose a course', loading: 'Loading courses…', due: 'Due date (optional)', submit: 'Assign',
    pickCourse: 'Choose a course.', loadFailed: 'Could not load the courses.', failed: 'Could not assign the course. Try again.',
  },
  team: {
    subtitle: 'People of your department: who is overdue and who needs help.', loading: 'Loading the team…', error: 'Could not load the team.', empty: 'There are no people in the team yet.',
    kpiLabel: 'Numbers of the team', kpiPeople: 'People', kpiLate: 'With overdue', kpiProgress: 'Average progress',
    tableLabel: 'Team', invited: 'Has not signed in yet', colPerson: 'Person', colCourses: 'Courses', colProgress: 'Progress', colOverdue: 'Overdue', colActions: 'Actions', remind: 'Remind', remindFor: 'Remind {{name}} about overdue courses',
    reminded: 'The reminder was sent to {{name}}.', notSent: 'Could not send the reminder to {{name}}.',
  },
  badge: {
    subtitle: 'A printed badge with a QR code. Scanning marks a person as present at a training.', brand: 'LearnSpace', cardLabel: 'Badge', notIssued: 'The badge has not been issued yet.', cannotIssue: 'A badge is issued to active learners, mentors and instructors.',
    markTitle: 'Mark by QR', markText: 'At a training a participant shows the badge, you scan the code, and the person is marked as present.', scan: 'Scan QR', noMarks: 'No marks yet.', when: 'When', event: 'Event', present: 'Present at the in-person training',
    scanTitle: 'Scan a badge', scanText: 'Point the camera at the code of the badge, or put in the code or the link from a scanner.', scanHint: 'The link or the code from the badge', scanSubmit: 'Mark', scanInvalid: 'This is not a badge code.', scanFailed: 'Could not mark this person. The badge may be revoked or not yours.',
  },
};

const ru: typeof en = {
  nav: { employeeCard: 'Карточка сотрудника', team: 'Моя команда', badge: 'Бейдж и QR' },
  manageEyebrow: 'Управление',
  person: { label: 'Пользователь' },
  views: {
    label: 'Сохранённые виды:', none: 'пока нет', save: 'Сохранить текущий вид', windowTitle: 'Сохранить вид', windowText: 'Запомним поиск и фильтры раздела «{{section}}», чтобы вернуться к ним одним нажатием.',
    name: 'Название', namePlaceholder: 'Например, Просроченные в Алматы', nameRequired: 'Назовите вид.',
  },
  users: {
    eyebrow: 'Люди', subtitle: 'Сотрудники, роли и доступ. {{count}} человек в системе.', export: 'Экспорт', import: 'Импорт', add: 'Добавить пользователя',
    tabUsers: 'Пользователи', tabInvitations: 'Приглашения', tabsLabel: 'Разделы списка', pagination: 'Страницы списка людей', prev: '← Назад', next: 'Вперёд →', selectRow: 'Выбрать {{name}}', selectAll: 'Выбрать всех на странице',
    kpiAll: 'Всего', kpiActive: 'Активные', kpiInvited: 'Ожидают входа', kpiOff: 'Отключены',
    searchPlaceholder: 'Имя, почта или должность', allRoles: 'Все роли', allDepartments: 'Все подразделения', allGroups: 'Все группы', groupLabel: 'Группа', resetFilters: 'Сбросить',
    colDepartment: 'Подразделение', colUser: 'Пользователь', colLogin: 'Вход', change: 'Изменить', openCard: 'Открыть карточку',
  },
  user: {
    createTitle: 'Добавить пользователя', editTitle: 'Редактировать пользователя', email: 'Почта', roleInSystem: 'Роль в системе', invite: 'Отправить приглашение на почту', sectionMore: 'Дополнительно', more: 'Ещё', groups: 'Группы', add: 'Добавить', phLast: 'Иванова', phFirst: 'Мария', phEmail: 'name@company.example', phPosition: 'Продавец-консультант', noPosition: '— Без должности —', unknownPosition: '{{title}} (нет в справочнике)', positionNeedsDepartment: 'Выберите подразделение: без него курсы должности не назначаются.', sectionRole: 'Роль и доступ',
    roleHint: { admin: 'Полный доступ ко всему', manager: 'Видит результаты своей команды', instructor: 'Ведёт курсы и проверяет', mentor: 'Сопровождает новичков', learner: 'Проходит назначенное обучение' },
  },
  export: {
    title: 'Экспорт пользователей', text: 'Файл Excel скачивается кнопкой внизу, а здесь таблица показана текстом: {{rows}}. Скопируйте и вставьте в Excel или Google Таблицы. Выгружено с учётом текущих фильтров.', rows_one: '{{count}} строка', rows_few: '{{count}} строки', rows_many: '{{count}} строк', rows_other: '{{count}} строк', loading: 'Готовим список…', area: 'Таблица в формате CSV', excel: 'Скачать Excel', copy: 'Скопировать', copied: 'Скопировано',
    h: { lastName: 'Фамилия', firstName: 'Имя', email: 'Почта', role: 'Роль', department: 'Подразделение', position: 'Должность', status: 'Статус', lastLogin: 'Последний вход' },
  },
  import: {
    note: { position_unknown: 'Должности нет в справочнике: курсы не назначатся.', position_without_department: 'Нет подразделения: курсы должности не назначатся.' }, noteLines: 'Строки: {{lines}}.',
    title: 'Импорт пользователей', text: 'Вставьте строки из Excel или файла CSV. Колонки: <b>Фамилия; Имя; Почта; Роль; Подразделение; Должность</b> (должность можно не писать). Каждый загруженный получит приглашение на почту.', data: 'Данные',
    placeholder: 'Иванов;Пётр;petr@company.example;Ученик;Колл-центр', sample: 'Иванов;Пётр;petr@company.example;Ученик;Колл-центр\nПетрова;Анна;anna@company.example;Менеджер;Продажи', pasteSample: 'Вставить пример', chooseFile: 'Выбрать файл CSV',
    load: 'Загрузить', empty: 'Пока нет данных для проверки.', rows: 'Строк', ready: 'Готовы к загрузке', withErrors: 'С ошибками', person: 'Пользователь', check: 'Проверить', created: 'Создано', done: 'Готово', list: 'Список', listLabel: 'Список людей',
    pagePlaceholder: 'Иванов;Пётр;petr@company.example;Ученик;Кассир;Продажи', pageHint: 'Нажмите «Проверить», и здесь появится результат.', pageSample: 'Иванов;Пётр;petr@company.example;Ученик;Кассир;Продажи\nПетрова;Анна;anna@company.example;Менеджер;Старший кассир;Продажи',
    resultTitle: 'Результат проверки', pageSubtitle: 'Вставьте список: фамилия; имя; почта; роль; должность; подразделение. Мы проверим его до импорта.', fromFile: 'Загрузить из файла',
  },
  card: {
    subtitle: 'Всё о человеке на одном экране: данные, курсы, результаты и история.', assign: 'Назначить курс', badge: 'Бейдж и QR', loading: 'Загружаем карточку…', error: 'Не удалось загрузить карточку этого человека.', noPlace: 'Должность и подразделение не указаны',
    kpiLabel: 'Цифры человека', kpiAssigned: 'Назначено курсов', kpiDone: 'Завершено', kpiOverdue: 'Просрочено', kpiScore: 'Средний балл',
    courses: 'Курсы', noCourses: 'Курсы ещё не назначены.', history: 'История', noHistory: 'Пока ничего не происходило.', due: 'Срок {{date}}',
    status: { assigned: 'Назначено', progress: 'В процессе', done: 'Завершено', overdue: 'Просрочено', cancelled: 'Отменено' },
    event: { assigned: 'Назначен курс «{{title}}»', completed: 'Завершён курс «{{title}}»', certificate: 'Сертификат за «{{title}}»', test: 'Тест «{{title}}»: {{score}}%' },
  },
  assign: {
    title: 'Назначить курс', text: 'Курс будет назначен: {{name}}.', course: 'Курс', choose: 'Выберите курс', loading: 'Загружаем курсы…', due: 'Срок (необязательно)', submit: 'Назначить',
    pickCourse: 'Выберите курс.', loadFailed: 'Не удалось загрузить курсы.', failed: 'Не удалось назначить курс. Попробуйте ещё раз.',
  },
  team: {
    subtitle: 'Сотрудники вашего подразделения: у кого просрочки и кому нужна помощь.', loading: 'Загружаем команду…', error: 'Не удалось загрузить команду.', empty: 'В команде пока никого нет.',
    kpiLabel: 'Цифры команды', kpiPeople: 'Сотрудников', kpiLate: 'С просрочками', kpiProgress: 'Средний прогресс',
    tableLabel: 'Команда', invited: 'Ещё не входил', colPerson: 'Сотрудник', colCourses: 'Курсов', colProgress: 'Прогресс', colOverdue: 'Просрочено', colActions: 'Действия', remind: 'Напомнить', remindFor: 'Напомнить {{name}} о просроченных курсах',
    reminded: 'Напоминание отправлено: {{name}}.', notSent: 'Не удалось отправить напоминание: {{name}}.',
  },
  badge: {
    subtitle: 'Печатный бейдж с QR-кодом. Сканирование отмечает человека на очном обучении.', brand: 'LearnSpace', cardLabel: 'Бейдж', notIssued: 'Бейдж ещё не выпущен.', cannotIssue: 'Бейдж выпускают активным ученикам, наставникам и преподавателям.',
    markTitle: 'Отметка по QR', markText: 'На обучении участник показывает бейдж, вы сканируете код, и он отмечается как присутствующий.', scan: 'Сканировать QR', noMarks: 'Отметок пока нет.', when: 'Когда', event: 'Событие', present: 'Присутствует на очном обучении',
    scanTitle: 'Сканировать бейдж', scanText: 'Наведите камеру на код бейджа или вставьте код или ссылку из сканера.', scanHint: 'Ссылка или код с бейджа', scanSubmit: 'Отметить', scanInvalid: 'Это не код бейджа.', scanFailed: 'Не удалось отметить человека. Возможно, бейдж отозван или чужой.',
  },
};

const kk: typeof en = {
  nav: { employeeCard: 'Қызметкер карточкасы', team: 'Менің командам', badge: 'Бейдж және QR' },
  manageEyebrow: 'Басқару',
  person: { label: 'Пайдаланушы' },
  views: {
    label: 'Сақталған көріністер:', none: 'әзірге жоқ', save: 'Ағымдағы көріністі сақтау', windowTitle: 'Көріністі сақтау', windowText: '«{{section}}» бөлімінің іздеуі мен сүзгілерін есте сақтаймыз, бір басумен оралуға болады.',
    name: 'Атауы', namePlaceholder: 'Мысалы, Алматыдағы мерзімі өткендер', nameRequired: 'Көріністі атаңыз.',
  },
  users: {
    eyebrow: 'Адамдар', subtitle: 'Қызметкерлер, рөлдер және қолжетімділік. Жүйеде {{count}} адам.', export: 'Экспорт', import: 'Импорттау', add: 'Пайдаланушы қосу',
    tabUsers: 'Пайдаланушылар', tabInvitations: 'Шақырулар', tabsLabel: 'Тізім бөлімдері', pagination: 'Адамдар тізімінің беттері', prev: '← Артқа', next: 'Алға →', selectRow: '{{name}} таңдау', selectAll: 'Беттегі барлығын таңдау',
    kpiAll: 'Барлығы', kpiActive: 'Белсенді', kpiInvited: 'Кіруді күтуде', kpiOff: 'Өшірілген',
    searchPlaceholder: 'Аты, пошта немесе лауазым', allRoles: 'Барлық рөлдер', allDepartments: 'Барлық бөлімшелер', allGroups: 'Барлық топтар', groupLabel: 'Топ', resetFilters: 'Тазалау',
    colDepartment: 'Бөлімше', colUser: 'Пайдаланушы', colLogin: 'Кіру', change: 'Өзгерту', openCard: 'Карточканы ашу',
  },
  user: {
    createTitle: 'Пайдаланушы қосу', editTitle: 'Пайдаланушыны өңдеу', email: 'Пошта', roleInSystem: 'Жүйедегі рөлі', invite: 'Поштаға шақыру жіберу', sectionMore: 'Қосымша', more: 'Тағы', groups: 'Топтар', add: 'Қосу', phLast: 'Иванова', phFirst: 'Мария', phEmail: 'name@company.example', phPosition: 'Сатушы-кеңесші', noPosition: '— Лауазымсыз —', unknownPosition: '{{title}} (анықтамалықта жоқ)', positionNeedsDepartment: 'Бөлімшені таңдаңыз: онсыз лауазым курстары тағайындалмайды.', sectionRole: 'Рөл және қолжетімділік',
    roleHint: { admin: 'Барлығына толық қолжетімділік', manager: 'Өз командасының нәтижелерін көреді', instructor: 'Курстарды жүргізеді және тексереді', mentor: 'Жаңадан келгендерді сүйемелдейді', learner: 'Тағайындалған оқудан өтеді' },
  },
  export: {
    title: 'Пайдаланушыларды экспорттау', text: 'Excel файлы төмендегі батырмамен жүктеледі, ал мұнда кесте мәтін түрінде көрсетілген: {{rows}}. Көшіріп, Excel немесе Google Sheets-ке қойыңыз. Ағымдағы сүзгілер ескерілді.', rows_one: '{{count}} жол', rows_few: '{{count}} жол', rows_many: '{{count}} жол', rows_other: '{{count}} жол', loading: 'Тізімді дайындаудамыз…', area: 'CSV пішіміндегі кесте', excel: 'Excel жүктеу', copy: 'Көшіру', copied: 'Көшірілді',
    h: { lastName: 'Тегі', firstName: 'Аты', email: 'Пошта', role: 'Рөл', department: 'Бөлімше', position: 'Лауазым', status: 'Мәртебе', lastLogin: 'Соңғы кіру' },
  },
  import: {
    note: { position_unknown: 'Лауазым анықтамалықта жоқ: курстар тағайындалмайды.', position_without_department: 'Бөлімше жоқ: лауазым курстары тағайындалмайды.' }, noteLines: 'Жолдар: {{lines}}.',
    title: 'Пайдаланушыларды импорттау', text: 'Excel немесе CSV файлынан жолдарды қойыңыз. Бағандар: <b>Тегі; Аты; Пошта; Рөл; Бөлімше; Лауазым</b> (лауазымды жазбауға болады). Жүктелген әркім поштаға шақыру алады.', data: 'Деректер',
    placeholder: 'Иванов;Пётр;petr@company.example;Оқушы;Колл-орталық', sample: 'Иванов;Пётр;petr@company.example;Оқушы;Колл-орталық\nПетрова;Анна;anna@company.example;Менеджер;Сатылым', pasteSample: 'Мысалды қою', chooseFile: 'CSV файлын таңдау',
    load: 'Жүктеу', empty: 'Тексеретін деректер әзірге жоқ.', rows: 'Жолдар', ready: 'Жүктеуге дайын', withErrors: 'Қателермен', person: 'Пайдаланушы', check: 'Тексеру', created: 'Жасалды', done: 'Дайын', list: 'Тізім', listLabel: 'Адамдар тізімі',
    pagePlaceholder: 'Иванов;Пётр;petr@company.example;Оқушы;Кассир;Сатылым', pageHint: '«Тексеру» түймесін басыңыз, нәтиже осында шығады.', pageSample: 'Иванов;Пётр;petr@company.example;Оқушы;Кассир;Сатылым\nПетрова;Анна;anna@company.example;Менеджер;Аға кассир;Сатылым',
    resultTitle: 'Тексеру нәтижесі', pageSubtitle: 'Тізімді қойыңыз: тегі; аты; пошта; рөл; лауазым; бөлімше. Импорт алдында тексереміз.', fromFile: 'Файлдан жүктеу',
  },
  card: {
    subtitle: 'Адам туралы бәрі бір экранда: деректер, курстар, нәтижелер және тарих.', assign: 'Курс тағайындау', badge: 'Бейдж және QR', loading: 'Карточка жүктелуде…', error: 'Бұл адамның карточкасын жүктеу мүмкін болмады.', noPlace: 'Лауазым мен бөлімше көрсетілмеген',
    kpiLabel: 'Адамның көрсеткіштері', kpiAssigned: 'Тағайындалған курстар', kpiDone: 'Аяқталған', kpiOverdue: 'Мерзімі өткен', kpiScore: 'Орташа балл',
    courses: 'Курстар', noCourses: 'Курстар әлі тағайындалмаған.', history: 'Тарих', noHistory: 'Әзірге ештеңе болған жоқ.', due: 'Мерзімі {{date}}',
    status: { assigned: 'Тағайындалды', progress: 'Орындалуда', done: 'Аяқталды', overdue: 'Мерзімі өтті', cancelled: 'Болдырылмады' },
    event: { assigned: '«{{title}}» курсы тағайындалды', completed: '«{{title}}» курсы аяқталды', certificate: '«{{title}}» үшін сертификат', test: '«{{title}}» тесті: {{score}}%' },
  },
  assign: {
    title: 'Курс тағайындау', text: 'Курс тағайындалады: {{name}}.', course: 'Курс', choose: 'Курсты таңдаңыз', loading: 'Курстар жүктелуде…', due: 'Мерзімі (міндетті емес)', submit: 'Тағайындау',
    pickCourse: 'Курсты таңдаңыз.', loadFailed: 'Курстарды жүктеу мүмкін болмады.', failed: 'Курсты тағайындау мүмкін болмады. Қайталап көріңіз.',
  },
  team: {
    subtitle: 'Бөлімшеңіздің қызметкерлері: кімде мерзімі өткені бар және кімге көмек керек.', loading: 'Команда жүктелуде…', error: 'Команданы жүктеу мүмкін болмады.', empty: 'Командада әзірге ешкім жоқ.',
    kpiLabel: 'Команда көрсеткіштері', kpiPeople: 'Қызметкерлер', kpiLate: 'Мерзімі өткендермен', kpiProgress: 'Орташа прогресс',
    tableLabel: 'Команда', invited: 'Әлі кірмеген', colPerson: 'Қызметкер', colCourses: 'Курстар', colProgress: 'Прогресс', colOverdue: 'Мерзімі өткен', colActions: 'Әрекеттер', remind: 'Еске салу', remindFor: '{{name}} адамына мерзімі өткен курстар туралы еске салу',
    reminded: 'Еске салу жіберілді: {{name}}.', notSent: 'Еске салуды жіберу мүмкін болмады: {{name}}.',
  },
  badge: {
    subtitle: 'QR-кодты баспа бейдж. Сканерлеу адамды күндізгі оқуда қатысушы деп белгілейді.', brand: 'LearnSpace', cardLabel: 'QR-бейдж', notIssued: 'Бейдж әлі шығарылмаған.', cannotIssue: 'Бейдж белсенді оқушыларға, тәлімгерлерге және оқытушыларға шығарылады.',
    markTitle: 'QR арқылы белгі', markText: 'Оқуда қатысушы бейджін көрсетеді, сіз кодты сканерлейсіз, ол қатысып отыр деп белгіленеді.', scan: 'QR сканерлеу', noMarks: 'Белгілер әзірге жоқ.', when: 'Қашан', event: 'Оқиға', present: 'Бетпе-бет оқуға қатысып отыр',
    scanTitle: 'Бейджді сканерлеу', scanText: 'Камераны бейдж кодына бағыттаңыз немесе сканерден кодты не сілтемені қойыңыз.', scanHint: 'Бейджден сілтеме немесе код', scanSubmit: 'Белгілеу', scanInvalid: 'Бұл бейдж коды емес.', scanFailed: 'Адамды белгілеу мүмкін болмады. Бейдж қайтарылған немесе бөтен болуы мүмкін.',
  },
};

const zh: typeof en = {
  nav: { employeeCard: '员工档案', team: '我的团队', badge: '工牌与二维码' },
  manageEyebrow: '管理',
  person: { label: '用户' },
  views: {
    label: '已保存的视图：', none: '暂无', save: '保存当前视图', windowTitle: '保存视图', windowText: '我们会记住“{{section}}”的搜索和筛选，方便一键返回。',
    name: '名称', namePlaceholder: '例如：阿拉木图逾期人员', nameRequired: '请为视图命名。',
  },
  users: {
    eyebrow: '人员', subtitle: '员工、角色和权限。系统中共有 {{count}} 人。', export: '导出', import: '导入', add: '添加用户',
    tabUsers: '用户', tabInvitations: '邀请', tabsLabel: '列表分区', pagination: '用户列表页码', prev: '← 上一页', next: '下一页 →', selectRow: '选择 {{name}}', selectAll: '选择本页所有人',
    kpiAll: '全部', kpiActive: '活跃', kpiInvited: '等待登录', kpiOff: '已停用',
    searchPlaceholder: '姓名、邮箱或职位', allRoles: '所有角色', allDepartments: '所有部门', allGroups: '所有小组', groupLabel: '小组', resetFilters: '重置',
    colDepartment: '部门', colUser: '用户', colLogin: '登录', change: '编辑', openCard: '打开档案',
  },
  user: {
    createTitle: '添加用户', editTitle: '编辑用户', email: '邮箱', roleInSystem: '系统角色', invite: '发送邮件邀请', sectionMore: '其他', more: '更多', groups: '用户组', add: '添加', phLast: '伊万诺娃', phFirst: '玛丽亚', phEmail: 'name@company.example', phPosition: '销售顾问', noPosition: '— 无职位 —', unknownPosition: '{{title}}（目录中没有）', positionNeedsDepartment: '请选择部门：没有部门就不会分配职位课程。', sectionRole: '角色与权限',
    roleHint: { admin: '拥有全部权限', manager: '查看本团队成绩', instructor: '授课并批改作业', mentor: '带教新人', learner: '完成分配的培训' },
  },
  export: {
    title: '导出用户', text: 'Excel 文件用下方按钮下载，这里以文本显示表格：{{rows}}。复制后粘贴到 Excel 或 Google 表格。已按当前筛选条件导出。', rows_one: '{{count}} 行', rows_few: '{{count}} 行', rows_many: '{{count}} 行', rows_other: '{{count}} 行', loading: '正在准备列表…', area: 'CSV 格式的表格', excel: '下载 Excel', copy: '复制', copied: '已复制',
    h: { lastName: '姓', firstName: '名', email: '邮箱', role: '角色', department: '部门', position: '职位', status: '状态', lastLogin: '最近登录' },
  },
  import: {
    note: { position_unknown: '目录中没有该职位：不会分配课程。', position_without_department: '没有部门：不会分配职位课程。' }, noteLines: '行：{{lines}}。',
    title: '导入用户', text: '粘贴来自 Excel 或 CSV 文件的行。列：<b>姓；名；邮箱；角色；部门；职位</b>（职位可以不填）。每位导入的用户都会收到邮件邀请。', data: '数据',
    placeholder: '伊万诺夫;彼得;petr@company.example;学员;客服中心', sample: '伊万诺夫;彼得;petr@company.example;学员;客服中心\n彼得罗娃;安娜;anna@company.example;经理;销售', pasteSample: '粘贴示例', chooseFile: '选择 CSV 文件',
    load: '导入', empty: '暂无可检查的数据。', rows: '行数', ready: '可导入', withErrors: '有错误', person: '用户', check: '检查', created: '已创建', done: '完成', list: '列表', listLabel: '人员列表',
    pagePlaceholder: '伊万诺夫;彼得;petr@company.example;学员;收银员;销售', pageHint: '点击“检查”，结果将显示在这里。', pageSample: '伊万诺夫;彼得;petr@company.example;学员;收银员;销售\n彼得罗娃;安娜;anna@company.example;经理;高级收银员;销售',
    resultTitle: '检查结果', pageSubtitle: '粘贴列表：姓；名；邮箱；角色；职位；部门。导入前我们会先检查。', fromFile: '从文件加载',
  },
  card: {
    subtitle: '一个屏幕了解一个人：资料、课程、成绩和历史。', assign: '分配课程', badge: '工牌与二维码', loading: '正在加载档案…', error: '无法加载此人的档案。', noPlace: '未填写职位和部门',
    kpiLabel: '个人数据', kpiAssigned: '已分配课程', kpiDone: '已完成', kpiOverdue: '已逾期', kpiScore: '平均分',
    courses: '课程', noCourses: '尚未分配课程。', history: '历史', noHistory: '暂无记录。', due: '截止 {{date}}',
    status: { assigned: '已分配', progress: '进行中', done: '已完成', overdue: '已逾期', cancelled: '已取消' },
    event: { assigned: '已分配课程“{{title}}”', completed: '已完成课程“{{title}}”', certificate: '“{{title}}”证书', test: '测验“{{title}}”：{{score}}%' },
  },
  assign: {
    title: '分配课程', text: '课程将分配给：{{name}}。', course: '课程', choose: '选择课程', loading: '正在加载课程…', due: '截止日期（可选）', submit: '分配',
    pickCourse: '请选择课程。', loadFailed: '无法加载课程。', failed: '无法分配课程，请重试。',
  },
  team: {
    subtitle: '您部门的员工：谁有逾期任务，谁需要帮助。', loading: '正在加载团队…', error: '无法加载团队。', empty: '团队中还没有人。',
    kpiLabel: '团队数据', kpiPeople: '员工', kpiLate: '有逾期', kpiProgress: '平均进度',
    tableLabel: '团队', invited: '尚未登录', colPerson: '员工', colCourses: '课程数', colProgress: '进度', colOverdue: '逾期', colActions: '操作', remind: '提醒', remindFor: '提醒 {{name}} 完成逾期课程',
    reminded: '已向 {{name}} 发送提醒。', notSent: '无法向 {{name}} 发送提醒。',
  },
  badge: {
    subtitle: '带二维码的印刷工牌。扫码即可标记此人已到场参加线下培训。', brand: 'LearnSpace', cardLabel: '工牌', notIssued: '工牌尚未发放。', cannotIssue: '工牌发放给活跃的学员、导师和讲师。',
    markTitle: '扫码签到', markText: '培训时参与者出示工牌，您扫描二维码，即标记为已到场。', scan: '扫描二维码', noMarks: '暂无签到记录。', when: '时间', event: '事件', present: '出席线下培训',
    scanTitle: '扫描工牌', scanText: '将摄像头对准工牌二维码，或输入扫码枪读取的代码或链接。', scanHint: '工牌上的链接或代码', scanSubmit: '签到', scanInvalid: '这不是工牌二维码。', scanFailed: '无法为此人签到，工牌可能已被撤销或不属于您的组织。',
  },
};

export const peopleResources = { en, ru, kk, zh };
