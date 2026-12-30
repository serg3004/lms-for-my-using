// Stage 27.22: texts of the learner portal in the shape of the reference (menu, home, courses, tests, certificates, materials, notifications).
// A text that holds {{n}}, {{done}} or {{total}} keeps the placeholder in every language (see portalResources.spec.ts).

const en = {
  eyebrow: 'User portal',
  nav: {
    system: 'System', portal: 'User portal', home: 'My portal', courses: 'My courses', assignments: 'Assignments', tests: 'My tests',
    checklists: 'Checklists', progress: 'Progress', certificates: 'Certificates', materials: 'Materials', notifications: 'Notifications', profile: 'Profile',
  },
  shell: { details: 'Details' },
  status: { progress: 'In progress', overdue: 'Overdue', done: 'Completed' },
  due: 'Due',
  open: 'Open',
  continue: 'Continue',
  home: {
    hello: 'Hello,',
    role: 'User portal',
    switchRole: 'Switch role',
    overall: 'Overall progress',
    ofCourses: '{{done}} of {{total}} courses completed',
    continueTitle: 'Continue learning',
    nothingToContinue: 'Every assigned course is completed.',
    myCourses: 'My courses',
    noCourses: 'No courses are assigned to you yet.',
    certificates: 'Certificates',
    loading: 'Loading your portal...',
    loadError: 'Could not load the portal. Try again later.',
    sessionExpired: 'Your session has ended. Sign in again.',
  },
  courses: {
    title: 'My courses', subtitle: 'All the courses assigned to you.', filterAll: 'All courses', empty: 'No courses here yet.', emptyHint: 'Courses assigned to you appear here.',
    loading: 'Loading your courses...', loadError: 'Could not load your courses. Try again later.', lessons: '{{n}} lessons',
  },
  tests: {
    title: 'My tests', subtitle: 'Tests of your courses. The result appears at once.', best: 'Best: {{n}}%', passing: 'Passing: {{n}}%', notTaken: 'Not taken',
    take: 'Take', retake: 'Take again', resume: 'Resume', details: 'Details', answered: 'Answered', pending: 'Waiting for review', due: 'Due: {{date}}',
  },
  certificates: { window: 'Certificate', confirms: 'confirms that', passed: 'has successfully completed the course', passedLongread: 'has successfully studied', copy: 'Copy the number', copied: 'Number copied', page: 'Certificate page', title: 'Certificates', subtitle: 'Documents about the training you completed.', number: 'No. {{n}}', open: 'Open', revoked: 'Revoked' },
  materials: { about: 'Material for study.', download: 'Download',
    title: 'Materials', subtitle: 'Instructions, presentations and documents for your work.', search: 'Search a material', searchLabel: 'Search materials',
    file: 'File', link: 'Link', empty: 'No materials found.', openError: 'Could not open the material. Try again.', notReady: 'The file is not uploaded yet or is still being checked.', mine: 'Given to me directly',
  },
  notifications: {
    title: 'Notifications', subtitle: 'Assignments, deadlines and results.', markAll: 'Mark all as read', empty: 'No notifications yet.', unread: 'Unread',
    loading: 'Loading the notifications...', loadError: 'Could not load the notifications.', retry: 'Try again', updateError: 'Could not update the notification.',
  },
};

const ru: typeof en = {
  eyebrow: 'Портал пользователя',
  nav: {
    system: 'Система', portal: 'Портал пользователя', home: 'Мой портал', courses: 'Мои курсы', assignments: 'Назначения', tests: 'Мои тесты',
    checklists: 'Чек-листы', progress: 'Прогресс', certificates: 'Сертификаты', materials: 'Материалы', notifications: 'Уведомления', profile: 'Профиль',
  },
  shell: { details: 'Подробнее' },
  status: { progress: 'В процессе', overdue: 'Просрочено', done: 'Завершено' },
  due: 'Срок',
  open: 'Открыть',
  continue: 'Продолжить',
  home: {
    hello: 'Здравствуйте,',
    role: 'Портал пользователя',
    switchRole: 'Сменить роль',
    overall: 'Общий прогресс',
    ofCourses: '{{done}} из {{total}} курсов завершено',
    continueTitle: 'Продолжить обучение',
    nothingToContinue: 'Все назначенные курсы пройдены.',
    myCourses: 'Мои курсы',
    noCourses: 'Вам пока не назначено курсов.',
    certificates: 'Сертификаты',
    loading: 'Загружаем ваш портал...',
    loadError: 'Не удалось загрузить портал. Попробуйте позже.',
    sessionExpired: 'Сессия закончилась. Войдите снова.',
  },
  courses: {
    title: 'Мои курсы', subtitle: 'Все курсы, которые вам назначены.', filterAll: 'Все курсы', empty: 'Здесь пока нет курсов.', emptyHint: 'Назначенные вам курсы появятся здесь.',
    loading: 'Загружаем ваши курсы...', loadError: 'Не удалось загрузить курсы. Попробуйте позже.', lessons: '{{n}} уроков',
  },
  tests: {
    title: 'Мои тесты', subtitle: 'Тесты по вашим курсам. Результат появляется сразу.', best: 'Лучший: {{n}}%', passing: 'Проходной: {{n}}%', notTaken: 'Не пройден',
    take: 'Пройти', retake: 'Пройти снова', resume: 'Продолжить', details: 'Подробнее', answered: 'Отвечено', pending: 'Ждёт проверки', due: 'Срок: {{date}}',
  },
  certificates: { window: 'Сертификат', confirms: 'подтверждает, что', passed: 'успешно прошёл(а) курс', passedLongread: 'успешно изучил(а) материал', copy: 'Скопировать номер', copied: 'Номер скопирован', page: 'Страница сертификата', title: 'Сертификаты', subtitle: 'Документы о пройденном обучении.', number: '№ {{n}}', open: 'Открыть', revoked: 'Отозван' },
  materials: { about: 'Материал для изучения.', download: 'Скачать',
    title: 'Материалы', subtitle: 'Инструкции, презентации и документы для вашей работы.', search: 'Поиск материала', searchLabel: 'Поиск материалов',
    file: 'Файл', link: 'Ссылка', empty: 'Материалов не найдено.', openError: 'Не удалось открыть материал. Попробуйте ещё раз.', notReady: 'Файл ещё не загружен или проверяется.', mine: 'Выданы мне напрямую',
  },
  notifications: {
    title: 'Уведомления', subtitle: 'Назначения, сроки и результаты.', markAll: 'Отметить все как прочитанные', empty: 'Уведомлений пока нет.', unread: 'Не прочитано',
    loading: 'Загружаем уведомления...', loadError: 'Не удалось загрузить уведомления.', retry: 'Повторить', updateError: 'Не удалось обновить уведомление.',
  },
};

const kk: typeof en = {
  eyebrow: 'Пайдаланушы порталы',
  nav: {
    system: 'Жүйе', portal: 'Пайдаланушы порталы', home: 'Менің порталым', courses: 'Менің курстарым', assignments: 'Тағайындаулар', tests: 'Менің тесттерім',
    checklists: 'Чек-парақтар', progress: 'Үлгерім', certificates: 'Сертификаттар', materials: 'Материалдар', notifications: 'Хабарландырулар', profile: 'Профиль',
  },
  shell: { details: 'Толығырақ' },
  status: { progress: 'Орындалуда', overdue: 'Мерзімі өтті', done: 'Аяқталды' },
  due: 'Мерзімі',
  open: 'Ашу',
  continue: 'Жалғастыру',
  home: {
    hello: 'Сәлеметсіз бе,',
    role: 'Пайдаланушы порталы',
    switchRole: 'Рөлді ауыстыру',
    overall: 'Жалпы үлгерім',
    ofCourses: '{{total}} курстың {{done}} аяқталды',
    continueTitle: 'Оқуды жалғастыру',
    nothingToContinue: 'Тағайындалған барлық курс өтілді.',
    myCourses: 'Менің курстарым',
    noCourses: 'Сізге әзірге курс тағайындалмаған.',
    certificates: 'Сертификаттар',
    loading: 'Порталыңыз жүктелуде...',
    loadError: 'Порталды жүктеу мүмкін болмады. Кейінірек қайталаңыз.',
    sessionExpired: 'Сессия аяқталды. Қайта кіріңіз.',
  },
  courses: {
    title: 'Менің курстарым', subtitle: 'Сізге тағайындалған барлық курс.', filterAll: 'Барлық курс', empty: 'Мұнда әзірге курс жоқ.', emptyHint: 'Сізге тағайындалған курстар осында пайда болады.',
    loading: 'Курстарыңыз жүктелуде...', loadError: 'Курстарды жүктеу мүмкін болмады. Кейінірек қайталаңыз.', lessons: '{{n}} сабақ',
  },
  tests: {
    title: 'Менің тесттерім', subtitle: 'Курстарыңыз бойынша тесттер. Нәтиже бірден шығады.', best: 'Ең жақсысы: {{n}}%', passing: 'Өту балы: {{n}}%', notTaken: 'Өтілмеген',
    take: 'Өту', retake: 'Қайта өту', resume: 'Жалғастыру', details: 'Толығырақ', answered: 'Жауап берілді', pending: 'Тексеруді күтуде', due: 'Мерзімі: {{date}}',
  },
  certificates: { window: 'Сертификат', confirms: 'осы арқылы расталады:', passed: 'курсты сәтті аяқтады', passedLongread: 'материалды сәтті оқып шықты', copy: 'Нөмірді көшіру', copied: 'Нөмір көшірілді', page: 'Сертификат беті', title: 'Сертификаттар', subtitle: 'Өтілген оқу туралы құжаттар.', number: '№ {{n}}', open: 'Ашу', revoked: 'Кері қайтарылды' },
  materials: { about: 'Оқуға арналған материал.', download: 'Жүктеп алу',
    title: 'Материалдар', subtitle: 'Жұмысыңызға арналған нұсқаулықтар, презентациялар және құжаттар.', search: 'Материалды іздеу', searchLabel: 'Материалдарды іздеу',
    file: 'Файл', link: 'Сілтеме', empty: 'Материал табылмады.', openError: 'Материалды ашу мүмкін болмады. Қайталап көріңіз.', notReady: 'Файл әлі жүктелмеген немесе тексеріліп жатыр.', mine: 'Маған тікелей берілгендер',
  },
  notifications: {
    title: 'Хабарландырулар', subtitle: 'Тағайындаулар, мерзімдер және нәтижелер.', markAll: 'Барлығын оқылды деп белгілеу', empty: 'Хабарландыру әзірге жоқ.', unread: 'Оқылмаған',
    loading: 'Хабарландырулар жүктелуде...', loadError: 'Хабарландыруларды жүктеу мүмкін болмады.', retry: 'Қайталау', updateError: 'Хабарландыруды жаңарту мүмкін болмады.',
  },
};

const zh: typeof en = {
  eyebrow: '用户门户',
  nav: {
    system: '系统', portal: '用户门户', home: '我的门户', courses: '我的课程', assignments: '分配', tests: '我的测验',
    checklists: '检查表', progress: '进度', certificates: '证书', materials: '资料', notifications: '通知', profile: '个人资料',
  },
  shell: { details: '详情' },
  status: { progress: '进行中', overdue: '已逾期', done: '已完成' },
  due: '截止',
  open: '打开',
  continue: '继续',
  home: {
    hello: '您好，',
    role: '用户门户',
    switchRole: '切换角色',
    overall: '总体进度',
    ofCourses: '{{total}} 门课程中已完成 {{done}} 门',
    continueTitle: '继续学习',
    nothingToContinue: '所有已分配的课程都已完成。',
    myCourses: '我的课程',
    noCourses: '您还没有被分配课程。',
    certificates: '证书',
    loading: '正在加载您的门户……',
    loadError: '无法加载门户，请稍后再试。',
    sessionExpired: '会话已结束，请重新登录。',
  },
  courses: {
    title: '我的课程', subtitle: '分配给您的所有课程。', filterAll: '全部课程', empty: '这里还没有课程。', emptyHint: '分配给您的课程会显示在这里。',
    loading: '正在加载您的课程……', loadError: '无法加载课程，请稍后再试。', lessons: '{{n}} 节课',
  },
  tests: {
    title: '我的测验', subtitle: '您课程的测验，结果立即显示。', best: '最好成绩：{{n}}%', passing: '及格线：{{n}}%', notTaken: '未参加',
    take: '参加', retake: '再次参加', resume: '继续', details: '详情', answered: '已回答', pending: '等待审核', due: '截止：{{date}}',
  },
  certificates: { window: '证书', confirms: '兹证明', passed: '已顺利完成课程', passedLongread: '已顺利学完', copy: '复制编号', copied: '编号已复制', page: '证书页面', title: '证书', subtitle: '已完成培训的证明文件。', number: '编号 {{n}}', open: '打开', revoked: '已撤销' },
  materials: { about: '学习材料。', download: '下载',
    title: '资料', subtitle: '工作所需的说明、演示文稿和文件。', search: '搜索资料', searchLabel: '搜索资料',
    file: '文件', link: '链接', empty: '没有找到资料。', openError: '无法打开资料，请重试。', notReady: '文件尚未上传或仍在检查中。', mine: '直接发给我的',
  },
  notifications: {
    title: '通知', subtitle: '分配、截止日期和结果。', markAll: '全部标为已读', empty: '暂无通知。', unread: '未读',
    loading: '正在加载通知……', loadError: '无法加载通知。', retry: '重试', updateError: '无法更新通知。',
  },
};

export const portalResources = { en, ru, kk, zh };
