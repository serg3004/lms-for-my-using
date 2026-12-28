/** Stage 28.9: the screens «Роли» and «Роли и права». Right keys keep their dots, so they nest (`access.right.course.view`). */
type Rights = {
  dash: { view: string };
  course: { view: string; edit: string; publish: string; delete: string };
  task: { view: string; edit: string; delete: string };
  user: { view: string; edit: string; status: string; delete: string; import: string };
  assign: { view: string; edit: string; cancel: string };
  res: { view: string; export: string; cert: string };
  an: { build: string };
  mat: { view: string; upload: string; delete: string };
  studio: { use: string; publish: string };
  set: { org: string; roles: string; look: string; security: string; ai: string };
};
type ByRole = { admin: string; manager: string; instructor: string; mentor: string; learner: string };

type AccessResources = {
  eyebrow: string;
  role: ByRole;
  roleText: ByRole;
  group: { dash: string; course: string; task: string; user: string; assign: string; res: string; mat: string; studio: string; set: string };
  right: Rights;
  tip: Rights;
  cards: {
    title: string; subtitle: string; create: string; system: string; own: string; noText: string; users: string; granted: string; of: string;
    rights: string; people: string; more: string; edit: string; duplicate: string; remove: string; fine: string; assign: string;
    removeTitle: string; removeText: string; removed: string; saved: string; created: string;
    form: { createTitle: string; editTitle: string; copyTitle: string; name: string; namePlaceholder: string; text: string; textPlaceholder: string; color: string; colorOf: string; basedOn: string; noRights: string; copyName: string; create: string; save: string; cancel: string; nameRequired: string; nameTaken: string };
    who: { title: string; empty: string; add: string; pick: string; remove: string; removeOf: string; close: string; blocked: string; failed: string; open: string };
  };
  matrix: {
    title: string; subtitle: string; reset: string; resetTitle: string; resetText: string; resetDone: string; resetConfirm: string; search: string; copy: string; copyFrom: string; copyTo: string; copyButton: string; same: string; copied: string;
    right: string; groupToggle: string; cell: string; locked: string; nothing: string; checkTitle: string; checkText: string; person: string; personNone: string; allowed: string; denied: string;
    allSaved: string; changed: string; cancel: string; save: string; saved: string; saveError: string; loadError: string; loading: string; forbidden: string; cancelled: string;
  };
};

export const accessResources: Record<'en' | 'ru' | 'kk' | 'zh', AccessResources> = {
  en: {
    eyebrow: 'Access',
    role: { admin: 'Administrator', manager: 'Manager', instructor: 'Instructor', mentor: 'Mentor', learner: 'Learner' },
    roleText: {
      admin: 'Full access to all sections and settings',
      manager: 'Sees and leads the learning of their team',
      instructor: 'Creates courses and tasks and checks works',
      mentor: 'Supports newcomers and follows their progress',
      learner: 'Takes the assigned learning',
    },
    group: { dash: 'Dashboard', course: 'Courses', task: 'Tasks', user: 'Users', assign: 'Assignments', res: 'Results and analytics', mat: 'Materials', studio: 'Studio', set: 'Settings' },
    right: {
      dash: { view: 'See the dashboard' },
      course: { view: 'View courses', edit: 'Create and edit', publish: 'Publish and archive', delete: 'Delete courses' },
      task: { view: 'View tasks', edit: 'Create and edit', delete: 'Delete tasks' },
      user: { view: 'View users', edit: 'Create and edit', status: 'Switch access off and on', delete: 'Delete users', import: 'Import from a file' },
      assign: { view: 'View assignments', edit: 'Assign and move deadlines', cancel: 'Cancel and delete' },
      res: { view: 'See results', export: 'Export tables', cert: 'Issue certificates' },
      an: { build: 'Build own reports' },
      mat: { view: 'View materials', upload: 'Upload and attach', delete: 'Delete materials' },
      studio: { use: 'Open the studio', publish: 'Publish materials' },
      set: { org: 'Organization structure', roles: 'Roles and permissions', look: 'Appearance', security: 'Password policy', ai: 'AI helper' },
    },
    tip: {
      dash: { view: 'Opens the main page with the organization figures.' },
      course: { view: 'See the list of courses and open them without changing anything.', edit: 'Create courses and change existing ones: tasks, description, cover.', publish: 'Make a course visible to learners and move it to the archive.', delete: 'Delete courses for good. Their assignments go too.' },
      task: { view: 'See tasks and their results.', edit: 'Create tasks and change them.', delete: 'Delete tasks.' },
      user: { view: 'See the list of employees and their cards.', edit: 'Add employees and change their data and roles.', status: 'Temporarily close an employee’s sign-in and give it back.', delete: 'Remove employees from the system.', import: 'Load employees as a list from a file.' },
      assign: { view: 'See what is assigned and to whom.', edit: 'Assign courses to people, groups and departments, move deadlines.', cancel: 'Cancel and delete assignments.' },
      res: { view: 'Look at test results and progress.', export: 'Export results to a table.', cert: 'Issue certificates by hand.' },
      an: { build: 'Build own reports and analytics dashboards.' },
      mat: { view: 'Open library materials.', upload: 'Upload files and attach them to tasks.', delete: 'Delete materials from the library.' },
      studio: { use: 'Open the studio: longreads, checklists and tests.', publish: 'Publish studio materials for employees.' },
      set: { org: 'Change departments and the structure of the organization.', roles: 'Create roles and change rights. The most sensitive right.', look: 'Change the appearance, logo and start pages.', security: 'Change password requirements and two-step sign-in.', ai: 'Switch the helper on and set what it can do.' },
    },
    cards: {
      title: 'Roles', subtitle: 'Roles define what a person sees and does in the system.', create: 'Create role', system: 'System', own: 'Custom', noText: 'A custom role without a description', users: 'Users', granted: 'Rights given', of: '{{n}} of {{total}}',
      rights: 'Rights', people: 'People', more: 'More', edit: 'Edit', duplicate: 'Duplicate', remove: 'Delete', fine: 'Fine tuning of rights', assign: 'Give a role',
      removeTitle: 'Delete the role?', removeText: 'The role “{{name}}” will be moved to the archive. Its users ({{n}}) lose its rights.', removed: 'Role deleted', saved: 'Role saved', created: 'Role created. Set its rights under “Roles and permissions”',
      form: { createTitle: 'Create role', editTitle: 'Edit role', copyTitle: 'Duplicate role', name: 'Name', namePlaceholder: 'For example, Methodologist', text: 'Description', textPlaceholder: 'What a person with this role does', color: 'Color', colorOf: 'Color {{color}}', basedOn: 'Take the rights of a role', noRights: 'No rights — I will set them myself', copyName: '{{name}} (copy)', create: 'Create', save: 'Save', cancel: 'Cancel', nameRequired: 'Enter the role name', nameTaken: 'A role with this name already exists' },
      who: { title: 'People with the role “{{name}}”', empty: 'Nobody has this role yet.', add: 'Add', pick: 'Choose a person', remove: 'Remove', removeOf: 'Remove the role from {{name}}', close: 'Close', blocked: 'This role cannot be removed: the organization must keep an administrator, and you cannot remove your own administrator role.', failed: 'Could not change the role. Try again.', open: 'Open in the list of users' },
    },
    matrix: {
      title: 'Roles and permissions', subtitle: 'Tick what each role may do. Changes take effect after saving.', reset: 'Restore defaults', resetTitle: 'Restore the default rights?', resetText: 'The rights of the system roles become as installed. Custom roles stay as they are.', resetDone: 'Default rights restored', resetConfirm: 'Restore', search: 'Find a right', copy: 'Copy rights', copyFrom: 'Copy from', copyTo: 'Copy to', copyButton: 'Copy', same: 'Choose different roles', copied: 'Rights copied: {{from}} → {{to}}. Press “Save”',
      right: 'Right', groupToggle: 'All rights of the group “{{group}}” for the role {{role}}', cell: '{{right}}: {{role}}', locked: 'This right cannot be changed for this role', nothing: 'Nothing found. Change the query.', checkTitle: 'Check a person’s access', checkText: 'What the chosen employee can do', person: 'Employee', personNone: 'Choose an employee', allowed: 'Allowed', denied: 'Not allowed',
      allSaved: 'All changes are saved', changed: 'Rights changed: {{n}}', cancel: 'Cancel', save: 'Save', saved: 'Rights saved', saveError: 'Could not save the rights. Try again.', loadError: 'Could not load the rights.', loading: 'Loading rights...', forbidden: 'Only an administrator can manage roles.', cancelled: 'Changes cancelled',
    },
  },
  ru: {
    eyebrow: 'Доступ',
    role: { admin: 'Администратор', manager: 'Руководитель', instructor: 'Инструктор', mentor: 'Наставник', learner: 'Ученик' },
    roleText: {
      admin: 'Полный доступ ко всем разделам и настройкам',
      manager: 'Видит и ведёт обучение своей команды',
      instructor: 'Создаёт курсы, задания и проверяет работы',
      mentor: 'Сопровождает новичков и следит за прогрессом',
      learner: 'Проходит назначенное обучение',
    },
    group: { dash: 'Дашборд', course: 'Курсы', task: 'Задания', user: 'Пользователи', assign: 'Назначения', res: 'Результаты и аналитика', mat: 'Материалы', studio: 'Студия', set: 'Настройки' },
    right: {
      dash: { view: 'Видеть дашборд' },
      course: { view: 'Просматривать курсы', edit: 'Создавать и редактировать', publish: 'Публиковать и архивировать', delete: 'Удалять курсы' },
      task: { view: 'Просматривать задания', edit: 'Создавать и редактировать', delete: 'Удалять задания' },
      user: { view: 'Просматривать пользователей', edit: 'Создавать и редактировать', status: 'Отключать и включать доступ', delete: 'Удалять пользователей', import: 'Импортировать из файла' },
      assign: { view: 'Просматривать назначения', edit: 'Назначать и переносить сроки', cancel: 'Отменять и удалять' },
      res: { view: 'Смотреть результаты', export: 'Выгружать таблицы', cert: 'Выдавать сертификаты' },
      an: { build: 'Собирать свои отчёты' },
      mat: { view: 'Просматривать материалы', upload: 'Загружать и привязывать', delete: 'Удалять материалы' },
      studio: { use: 'Открывать студию', publish: 'Публиковать материалы' },
      set: { org: 'Организационная структура', roles: 'Роли и права', look: 'Оформление', security: 'Политика паролей', ai: 'AI-помощник' },
    },
    tip: {
      dash: { view: 'Открывает главную страницу с показателями организации.' },
      course: { view: 'Видеть список курсов и открывать их, ничего не меняя.', edit: 'Создавать новые курсы и менять существующие: уроки, описание, обложку.', publish: 'Делать курс видимым для учеников и убирать его в архив.', delete: 'Удалять курсы насовсем. Назначения по ним тоже пропадут.' },
      task: { view: 'Видеть задания и их результаты.', edit: 'Создавать задания и менять их.', delete: 'Удалять задания.' },
      user: { view: 'Видеть список сотрудников и их карточки.', edit: 'Добавлять сотрудников и менять их данные и роли.', status: 'Временно закрывать вход сотруднику и возвращать его.', delete: 'Удалять сотрудников из системы.', import: 'Загружать сотрудников списком из файла.' },
      assign: { view: 'Видеть, кому и что назначено.', edit: 'Назначать курсы людям, группам и подразделениям, переносить сроки.', cancel: 'Отменять и удалять назначения.' },
      res: { view: 'Смотреть результаты тестов и прогресс.', export: 'Выгружать результаты в таблицу.', cert: 'Выдавать сертификаты вручную.' },
      an: { build: 'Собирать свои отчёты и дашборды аналитики.' },
      mat: { view: 'Открывать материалы библиотеки.', upload: 'Загружать файлы и привязывать их к урокам.', delete: 'Удалять материалы из библиотеки.' },
      studio: { use: 'Открывать студию: лонгриды, чек-листы и тесты.', publish: 'Публиковать материалы студии для сотрудников.' },
      set: { org: 'Менять подразделения и структуру организации.', roles: 'Создавать роли и менять права. Самое чувствительное право.', look: 'Менять оформление, логотип и стартовые страницы.', security: 'Менять требования к паролям и двухэтапный вход.', ai: 'Включать помощника и настраивать, что он умеет.' },
    },
    cards: {
      title: 'Роли', subtitle: 'Роли определяют, что видит и делает человек в системе.', create: 'Создать роль', system: 'Системная', own: 'Своя', noText: 'Своя роль без описания', users: 'Пользователей', granted: 'Прав выдано', of: '{{n}} из {{total}}',
      rights: 'Права', people: 'Люди', more: 'Ещё', edit: 'Изменить', duplicate: 'Дублировать', remove: 'Удалить', fine: 'Тонкая настройка прав', assign: 'Выдать роль',
      removeTitle: 'Удалить роль?', removeText: 'Роль «{{name}}» уйдёт в архив. Её пользователи ({{n}}) потеряют права этой роли.', removed: 'Роль удалена', saved: 'Роль сохранена', created: 'Роль создана. Настройте права в разделе «Роли и права»',
      form: { createTitle: 'Создать роль', editTitle: 'Изменить роль', copyTitle: 'Дублировать роль', name: 'Название', namePlaceholder: 'Например, Методист', text: 'Описание', textPlaceholder: 'Чем занимается человек с этой ролью', color: 'Цвет', colorOf: 'Цвет {{color}}', basedOn: 'Взять права у роли', noRights: 'Без прав — настрою сам', copyName: '{{name}} (копия)', create: 'Создать', save: 'Сохранить', cancel: 'Отмена', nameRequired: 'Укажите название роли', nameTaken: 'Роль с таким названием уже есть' },
      who: { title: 'Люди с ролью «{{name}}»', empty: 'Этой роли пока ни у кого нет.', add: 'Добавить', pick: 'Выберите человека', remove: 'Убрать', removeOf: 'Убрать роль у {{name}}', close: 'Закрыть', blocked: 'Эту роль убрать нельзя: в организации должен остаться администратор, и свою роль администратора убрать нельзя.', failed: 'Не удалось изменить роль. Попробуйте ещё раз.', open: 'Открыть в списке пользователей' },
    },
    matrix: {
      title: 'Роли и права', subtitle: 'Отметьте, что может делать каждая роль. Изменения вступят в силу после сохранения.', reset: 'Вернуть стандартные', resetTitle: 'Вернуть стандартные права?', resetText: 'Права системных ролей станут такими, как при установке. Свои роли не изменятся.', resetDone: 'Стандартные права возвращены', resetConfirm: 'Вернуть', search: 'Найти право', copy: 'Скопировать права', copyFrom: 'Откуда копировать', copyTo: 'Куда копировать', copyButton: 'Скопировать', same: 'Выберите разные роли', copied: 'Права скопированы: {{from}} → {{to}}. Нажмите «Сохранить»',
      right: 'Право', groupToggle: 'Все права группы «{{group}}» для роли {{role}}', cell: '{{right}}: {{role}}', locked: 'Это право для этой роли не меняется', nothing: 'Ничего не найдено. Измените запрос.', checkTitle: 'Проверить доступ человека', checkText: 'Что сможет сделать выбранный сотрудник', person: 'Сотрудник', personNone: 'Выберите сотрудника', allowed: 'Можно', denied: 'Нельзя',
      allSaved: 'Все изменения сохранены', changed: 'Изменено прав: {{n}}', cancel: 'Отменить', save: 'Сохранить', saved: 'Права сохранены', saveError: 'Не удалось сохранить права. Попробуйте ещё раз.', loadError: 'Не удалось загрузить права.', loading: 'Загрузка прав...', forbidden: 'Управлять ролями может только администратор.', cancelled: 'Изменения отменены',
    },
  },
  kk: {
    eyebrow: 'Қолжетімділік',
    role: { admin: 'Әкімші', manager: 'Басшы', instructor: 'Оқытушы', mentor: 'Тәлімгер', learner: 'Оқушы' },
    roleText: {
      admin: 'Барлық бөлімдер мен баптауларға толық қолжетімділік',
      manager: 'Өз командасының оқуын көреді және жүргізеді',
      instructor: 'Курстар мен тапсырмалар жасайды, жұмыстарды тексереді',
      mentor: 'Жаңадан келгендерге көмектеседі және үлгерімін қадағалайды',
      learner: 'Тағайындалған оқудан өтеді',
    },
    group: { dash: 'Дашборд', course: 'Курстар', task: 'Тапсырмалар', user: 'Пайдаланушылар', assign: 'Тағайындаулар', res: 'Нәтижелер мен талдау', mat: 'Материалдар', studio: 'Студия', set: 'Баптаулар' },
    right: {
      dash: { view: 'Дашбордты көру' },
      course: { view: 'Курстарды қарау', edit: 'Жасау және өңдеу', publish: 'Жариялау және мұрағаттау', delete: 'Курстарды жою' },
      task: { view: 'Тапсырмаларды қарау', edit: 'Жасау және өңдеу', delete: 'Тапсырмаларды жою' },
      user: { view: 'Пайдаланушыларды қарау', edit: 'Жасау және өңдеу', status: 'Кіруді өшіру және қосу', delete: 'Пайдаланушыларды жою', import: 'Файлдан импорттау' },
      assign: { view: 'Тағайындауларды қарау', edit: 'Тағайындау және мерзімді ауыстыру', cancel: 'Болдырмау және жою' },
      res: { view: 'Нәтижелерді көру', export: 'Кестелерді жүктеп алу', cert: 'Сертификат беру' },
      an: { build: 'Өз есептерін құрастыру' },
      mat: { view: 'Материалдарды қарау', upload: 'Жүктеу және тіркеу', delete: 'Материалдарды жою' },
      studio: { use: 'Студияны ашу', publish: 'Материалдарды жариялау' },
      set: { org: 'Ұйым құрылымы', roles: 'Рөлдер мен құқықтар', look: 'Безендіру', security: 'Құпиясөз саясаты', ai: 'AI-көмекші' },
    },
    tip: {
      dash: { view: 'Ұйым көрсеткіштері бар басты бетті ашады.' },
      course: { view: 'Курстар тізімін көру және ештеңе өзгертпей ашу.', edit: 'Жаңа курстар жасау және бар курстарды өзгерту: тапсырмалар, сипаттама, мұқаба.', publish: 'Курсты оқушыларға көрсету және мұрағатқа жіберу.', delete: 'Курстарды біржола жою. Олардың тағайындаулары да жойылады.' },
      task: { view: 'Тапсырмалар мен олардың нәтижелерін көру.', edit: 'Тапсырмалар жасау және өзгерту.', delete: 'Тапсырмаларды жою.' },
      user: { view: 'Қызметкерлер тізімі мен карточкаларын көру.', edit: 'Қызметкерлерді қосу, деректері мен рөлдерін өзгерту.', status: 'Қызметкердің кіруін уақытша жабу және қайтару.', delete: 'Қызметкерлерді жүйеден жою.', import: 'Қызметкерлерді файлдан тізіммен жүктеу.' },
      assign: { view: 'Кімге не тағайындалғанын көру.', edit: 'Адамдарға, топтар мен бөлімшелерге курс тағайындау, мерзімді ауыстыру.', cancel: 'Тағайындауларды болдырмау және жою.' },
      res: { view: 'Тест нәтижелері мен үлгерімді көру.', export: 'Нәтижелерді кестеге жүктеп алу.', cert: 'Сертификатты қолмен беру.' },
      an: { build: 'Өз есептері мен талдау дашбордтарын құрастыру.' },
      mat: { view: 'Кітапхана материалдарын ашу.', upload: 'Файлдарды жүктеу және сабақтарға тіркеу.', delete: 'Материалдарды кітапханадан жою.' },
      studio: { use: 'Студияны ашу: лонгридтер, чек-парақтар және тесттер.', publish: 'Студия материалдарын қызметкерлерге жариялау.' },
      set: { org: 'Бөлімшелер мен ұйым құрылымын өзгерту.', roles: 'Рөл жасау және құқықтарды өзгерту. Ең сезімтал құқық.', look: 'Безендіруді, логотипті және бастапқы беттерді өзгерту.', security: 'Құпиясөз талаптары мен екі қадамды кіруді өзгерту.', ai: 'Көмекшіні қосу және не істей алатынын баптау.' },
    },
    cards: {
      title: 'Рөлдер', subtitle: 'Рөлдер адамның жүйеде не көретінін және не істейтінін анықтайды.', create: 'Рөл жасау', system: 'Жүйелік', own: 'Жеке', noText: 'Сипаттамасы жоқ жеке рөл', users: 'Пайдаланушылар', granted: 'Берілген құқық', of: '{{total}} ішінен {{n}}',
      rights: 'Құқықтар', people: 'Адамдар', more: 'Тағы', edit: 'Өзгерту', duplicate: 'Көшірмесін жасау', remove: 'Жою', fine: 'Құқықтарды дәл баптау', assign: 'Рөл беру',
      removeTitle: 'Рөл жойылсын ба?', removeText: '«{{name}}» рөлі мұрағатқа жіберіледі. Оның пайдаланушылары ({{n}}) бұл рөлдің құқықтарынан айырылады.', removed: 'Рөл жойылды', saved: 'Рөл сақталды', created: 'Рөл жасалды. Құқықтарын «Рөлдер мен құқықтар» бөлімінде баптаңыз',
      form: { createTitle: 'Рөл жасау', editTitle: 'Рөлді өзгерту', copyTitle: 'Рөлдің көшірмесі', name: 'Атауы', namePlaceholder: 'Мысалы, Әдіскер', text: 'Сипаттама', textPlaceholder: 'Бұл рөлдегі адам не істейді', color: 'Түсі', colorOf: 'Түс {{color}}', basedOn: 'Құқықтарды мына рөлден алу', noRights: 'Құқықсыз — өзім баптаймын', copyName: '{{name}} (көшірме)', create: 'Жасау', save: 'Сақтау', cancel: 'Бас тарту', nameRequired: 'Рөл атауын көрсетіңіз', nameTaken: 'Мұндай атаумен рөл бар' },
      who: { title: '«{{name}}» рөліндегі адамдар', empty: 'Бұл рөл әзірге ешкімде жоқ.', add: 'Қосу', pick: 'Адамды таңдаңыз', remove: 'Алып тастау', removeOf: '{{name}} пайдаланушысынан рөлді алу', close: 'Жабу', blocked: 'Бұл рөлді алуға болмайды: ұйымда әкімші қалуы керек, ал өз әкімші рөліңізді алуға болмайды.', failed: 'Рөлді өзгерту мүмкін болмады. Қайталап көріңіз.', open: 'Пайдаланушылар тізімінде ашу' },
    },
    matrix: {
      title: 'Рөлдер мен құқықтар', subtitle: 'Әр рөл не істей алатынын белгілеңіз. Өзгерістер сақтағаннан кейін күшіне енеді.', reset: 'Стандартты қайтару', resetTitle: 'Стандартты құқықтар қайтарылсын ба?', resetText: 'Жүйелік рөлдердің құқықтары орнатылғандағыдай болады. Жеке рөлдер өзгермейді.', resetDone: 'Стандартты құқықтар қайтарылды', resetConfirm: 'Қайтару', search: 'Құқықты табу', copy: 'Құқықтарды көшіру', copyFrom: 'Қайдан көшіру', copyTo: 'Қайда көшіру', copyButton: 'Көшіру', same: 'Әртүрлі рөлдерді таңдаңыз', copied: 'Құқықтар көшірілді: {{from}} → {{to}}. «Сақтау» түймесін басыңыз',
      right: 'Құқық', groupToggle: '{{role}} рөлі үшін «{{group}}» тобының барлық құқықтары', cell: '{{right}}: {{role}}', locked: 'Бұл рөл үшін бұл құқық өзгермейді', nothing: 'Ештеңе табылмады. Сұранысты өзгертіңіз.', checkTitle: 'Адамның қолжетімділігін тексеру', checkText: 'Таңдалған қызметкер не істей алады', person: 'Қызметкер', personNone: 'Қызметкерді таңдаңыз', allowed: 'Болады', denied: 'Болмайды',
      allSaved: 'Барлық өзгерістер сақталды', changed: 'Өзгертілген құқық: {{n}}', cancel: 'Болдырмау', save: 'Сақтау', saved: 'Құқықтар сақталды', saveError: 'Құқықтарды сақтау мүмкін болмады. Қайталап көріңіз.', loadError: 'Құқықтарды жүктеу мүмкін болмады.', loading: 'Құқықтар жүктелуде...', forbidden: 'Рөлдерді тек әкімші басқара алады.', cancelled: 'Өзгерістер болдырылмады',
    },
  },
  zh: {
    eyebrow: '访问权限',
    role: { admin: '管理员', manager: '主管', instructor: '讲师', mentor: '导师', learner: '学员' },
    roleText: {
      admin: '可访问所有版块和设置',
      manager: '查看并带领本团队的学习',
      instructor: '创建课程和任务并批改作业',
      mentor: '帮助新人并跟进进度',
      learner: '完成指派的学习',
    },
    group: { dash: '仪表板', course: '课程', task: '任务', user: '用户', assign: '指派', res: '结果与分析', mat: '资料', studio: '工作室', set: '设置' },
    right: {
      dash: { view: '查看仪表板' },
      course: { view: '查看课程', edit: '创建和编辑', publish: '发布和归档', delete: '删除课程' },
      task: { view: '查看任务', edit: '创建和编辑', delete: '删除任务' },
      user: { view: '查看用户', edit: '创建和编辑', status: '停用和启用访问', delete: '删除用户', import: '从文件导入' },
      assign: { view: '查看指派', edit: '指派和调整期限', cancel: '取消和删除' },
      res: { view: '查看结果', export: '导出表格', cert: '颁发证书' },
      an: { build: '创建自己的报告' },
      mat: { view: '查看资料', upload: '上传和关联', delete: '删除资料' },
      studio: { use: '打开工作室', publish: '发布资料' },
      set: { org: '组织架构', roles: '角色与权限', look: '外观', security: '密码策略', ai: 'AI 助手' },
    },
    tip: {
      dash: { view: '打开包含组织指标的首页。' },
      course: { view: '查看课程列表并打开课程，不做任何修改。', edit: '创建新课程并修改现有课程：任务、说明、封面。', publish: '让课程对学员可见或将其归档。', delete: '彻底删除课程。相关指派也会消失。' },
      task: { view: '查看任务及其结果。', edit: '创建和修改任务。', delete: '删除任务。' },
      user: { view: '查看员工列表和员工卡片。', edit: '添加员工并修改其资料和角色。', status: '暂时关闭员工的登录并恢复。', delete: '从系统中删除员工。', import: '从文件批量导入员工。' },
      assign: { view: '查看指派给谁、指派了什么。', edit: '向个人、小组和部门指派课程，调整期限。', cancel: '取消和删除指派。' },
      res: { view: '查看测试结果和进度。', export: '将结果导出为表格。', cert: '手动颁发证书。' },
      an: { build: '创建自己的报告和分析仪表板。' },
      mat: { view: '打开资料库中的资料。', upload: '上传文件并关联到任务。', delete: '从资料库删除资料。' },
      studio: { use: '打开工作室：长文、检查清单和测试。', publish: '向员工发布工作室资料。' },
      set: { org: '修改部门和组织架构。', roles: '创建角色并修改权限。最敏感的权限。', look: '修改外观、徽标和起始页。', security: '修改密码要求和两步登录。', ai: '启用助手并设置其功能。' },
    },
    cards: {
      title: '角色', subtitle: '角色决定一个人在系统中能看到和能做什么。', create: '创建角色', system: '系统', own: '自定义', noText: '没有说明的自定义角色', users: '用户数', granted: '已授权限', of: '{{n}} / {{total}}',
      rights: '权限', people: '人员', more: '更多', edit: '编辑', duplicate: '复制', remove: '删除', fine: '权限细调', assign: '授予角色',
      removeTitle: '删除角色？', removeText: '角色“{{name}}”将移入归档。其用户（{{n}}）将失去该角色的权限。', removed: '角色已删除', saved: '角色已保存', created: '角色已创建。请在“角色与权限”中设置权限',
      form: { createTitle: '创建角色', editTitle: '编辑角色', copyTitle: '复制角色', name: '名称', namePlaceholder: '例如：教学设计师', text: '说明', textPlaceholder: '担任该角色的人做什么', color: '颜色', colorOf: '颜色 {{color}}', basedOn: '沿用某角色的权限', noRights: '无权限——我自己设置', copyName: '{{name}}（副本）', create: '创建', save: '保存', cancel: '取消', nameRequired: '请输入角色名称', nameTaken: '已存在同名角色' },
      who: { title: '角色“{{name}}”的人员', empty: '目前还没有人拥有该角色。', add: '添加', pick: '选择人员', remove: '移除', removeOf: '移除 {{name}} 的角色', close: '关闭', blocked: '无法移除该角色：组织必须保留管理员，且不能移除自己的管理员角色。', failed: '无法更改角色，请重试。', open: '在用户列表中打开' },
    },
    matrix: {
      title: '角色与权限', subtitle: '勾选每个角色可以做什么。保存后生效。', reset: '恢复默认', resetTitle: '恢复默认权限？', resetText: '系统角色的权限将恢复为安装时的状态。自定义角色不变。', resetDone: '已恢复默认权限', resetConfirm: '恢复', search: '查找权限', copy: '复制权限', copyFrom: '复制来源', copyTo: '复制目标', copyButton: '复制', same: '请选择不同的角色', copied: '权限已复制：{{from}} → {{to}}。请点击“保存”',
      right: '权限', groupToggle: '角色{{role}}的“{{group}}”组全部权限', cell: '{{right}}：{{role}}', locked: '该角色的此权限不可更改', nothing: '未找到。请修改查询。', checkTitle: '检查某人的访问权限', checkText: '所选员工能做什么', person: '员工', personNone: '请选择员工', allowed: '允许', denied: '不允许',
      allSaved: '所有更改已保存', changed: '已更改权限：{{n}}', cancel: '撤销', save: '保存', saved: '权限已保存', saveError: '无法保存权限，请重试。', loadError: '无法加载权限。', loading: '正在加载权限...', forbidden: '只有管理员可以管理角色。', cancelled: '已撤销更改',
    },
  },
};
