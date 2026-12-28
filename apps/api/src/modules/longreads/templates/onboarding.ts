import { defineTemplate } from './define.js';

const ru = {
  name: 'Онбординг', description: 'Первые дни нового сотрудника: компания, ценности, первая неделя, наставник и первые задачи.',
  c1: 'Добро пожаловать', picture: 'Приветствие нового коллеги', lead: 'Тепло поприветствуйте нового сотрудника и расскажите, чем занимается компания.',
  waving: 'Коллега машет рукой в знак приветствия', numbers: [['лет', 'работаем (пример)'], ['чел.', 'в команде (пример)'], ['гор.', 'где мы есть (пример)']],
  c2: 'Наши ценности', values: [['Забота', 'О клиенте и друг о друге'], ['Качество', 'Делаем так, как для себя'], ['Команда', 'Помогаем и спрашиваем']],
  saying: 'Нет глупых вопросов в первые недели.', author: 'Руководитель команды',
  c3: 'Первая неделя', team: 'Команда за общим столом', week: [['День 1', 'Знакомство', 'Команда, рабочее место, доступы.'], ['День 2', 'Правила', 'Инструктажи и внутренний порядок.'], ['День 3–4', 'Практика', 'Первые задачи вместе с наставником.'], ['День 5', 'Итоги', 'Разговор с руководителем о первой неделе.']],
  c4: 'Разговор с наставником', names: ['Наставник', 'Новичок'], talk: ['Привет! Я помогу тебе в первые недели. Что пока непонятно?', 'Не знаю, к кому идти с вопросом про график.', 'График ведёт руководитель смены. Я познакомлю вас сегодня.', 'Спасибо! А если вопрос срочный?', 'Пиши мне сразу, не жди.'],
  c5: 'Первые задачи', tasks: ['Пройти инструктажи', 'Познакомиться с командой', 'Выполнить первую рабочую задачу', 'Задать наставнику три вопроса'],
  cards: [['Где мой график?', 'У руководителя смены'], ['Кто мой наставник?', 'Впишите имя и контакт'], ['Куда писать о проблеме?', 'Впишите общий чат или телефон']],
  ask: 'Как прошла ваша первая неделя?',
};
const en: typeof ru = {
  name: 'Onboarding', description: 'The first days of a new employee: the company, its values, the first week, a mentor and the first tasks.',
  c1: 'Welcome', picture: 'Welcoming a new colleague', lead: 'Welcome the new employee warmly and explain what the company does.',
  waving: 'A colleague waves hello', numbers: [['yrs', 'in business (example)'], ['ppl', 'in the team (example)'], ['cities', 'where we are (example)']],
  c2: 'Our values', values: [['Care', 'For customers and each other'], ['Quality', 'We do it as for ourselves'], ['Team', 'We help and we ask']],
  saying: 'There are no silly questions in the first weeks.', author: 'Team lead',
  c3: 'The first week', team: 'A team around one table', week: [['Day 1', 'Getting to know us', 'The team, your place, your access.'], ['Day 2', 'Rules', 'Briefings and house rules.'], ['Days 3–4', 'Practice', 'First tasks together with your mentor.'], ['Day 5', 'Summing up', 'A talk with your manager about the week.']],
  c4: 'A talk with your mentor', names: ['Mentor', 'Newcomer'], talk: ['Hi! I will help you in your first weeks. What is unclear so far?', 'I do not know who to ask about the schedule.', 'The shift lead keeps the schedule. I will introduce you today.', 'Thank you! And if it is urgent?', 'Write to me straight away, do not wait.'],
  c5: 'First tasks', tasks: ['Take the briefings', 'Meet the team', 'Complete your first work task', 'Ask your mentor three questions'],
  cards: [['Where is my schedule?', 'With the shift lead'], ['Who is my mentor?', 'Put the name and contact here'], ['Where do I report a problem?', 'Put the chat or phone here']],
  ask: 'How was your first week?',
};
const kk: typeof ru = {
  name: 'Онбординг', description: 'Жаңа қызметкердің алғашқы күндері: компания, құндылықтар, бірінші апта, тәлімгер және алғашқы тапсырмалар.',
  c1: 'Қош келдіңіз', picture: 'Жаңа әріптесті қарсы алу', lead: 'Жаңа қызметкерді жылы қарсы алып, компанияның немен айналысатынын айтыңыз.',
  waving: 'Әріптес қол бұлғап амандасады', numbers: [['жыл', 'жұмыс істейміз (мысал)'], ['адам', 'командада (мысал)'], ['қала', 'біз бар жерлер (мысал)']],
  c2: 'Біздің құндылықтар', values: [['Қамқорлық', 'Клиентке және бір-бірімізге'], ['Сапа', 'Өзімізге істегендей істейміз'], ['Команда', 'Көмектесеміз және сұраймыз']],
  saying: 'Алғашқы апталарда ақымақ сұрақ болмайды.', author: 'Команда басшысы',
  c3: 'Бірінші апта', team: 'Бір үстел басындағы команда', week: [['1-күн', 'Танысу', 'Команда, жұмыс орны, рұқсаттар.'], ['2-күн', 'Ережелер', 'Нұсқаулықтар және ішкі тәртіп.'], ['3–4-күн', 'Практика', 'Тәлімгермен бірге алғашқы тапсырмалар.'], ['5-күн', 'Қорытынды', 'Апта туралы басшымен әңгіме.']],
  c4: 'Тәлімгермен әңгіме', names: ['Тәлімгер', 'Жаңадан келген'], talk: ['Сәлем! Алғашқы апталарда көмектесемін. Әзірге не түсініксіз?', 'Кесте туралы кімнен сұрарымды білмеймін.', 'Кестені ауысым басшысы жүргізеді. Бүгін таныстырамын.', 'Рақмет! Ал шұғыл болса ше?', 'Бірден маған жаз, күтпе.'],
  c5: 'Алғашқы тапсырмалар', tasks: ['Нұсқаулықтардан өту', 'Командамен танысу', 'Алғашқы жұмыс тапсырмасын орындау', 'Тәлімгерге үш сұрақ қою'],
  cards: [['Кестем қайда?', 'Ауысым басшысында'], ['Тәлімгерім кім?', 'Аты мен байланысын жазыңыз'], ['Мәселе туралы қайда жазамын?', 'Чат немесе телефонды жазыңыз']],
  ask: 'Бірінші аптаңыз қалай өтті?',
};
const zh: typeof ru = {
  name: '入职引导', description: '新员工的最初几天：公司、价值观、第一周、导师和首批任务。',
  c1: '欢迎加入', picture: '欢迎新同事', lead: '热情欢迎新员工，并介绍公司做什么。',
  waving: '同事挥手问好', numbers: [['年', '经营时间（示例）'], ['人', '团队人数（示例）'], ['城', '业务城市（示例）']],
  c2: '我们的价值观', values: [['关怀', '关心客户，也关心彼此'], ['品质', '像为自己做事一样'], ['团队', '互相帮助，敢于提问']],
  saying: '最初几周没有傻问题。', author: '团队负责人',
  c3: '第一周', team: '围坐在一起的团队', week: [['第1天', '认识大家', '团队、工位、权限。'], ['第2天', '规则', '培训和内部制度。'], ['第3–4天', '实践', '在导师陪同下完成首批任务。'], ['第5天', '总结', '与主管聊聊第一周。']],
  c4: '与导师对话', names: ['导师', '新人'], talk: ['你好！最初几周我来帮你。现在有什么不清楚的？', '我不知道排班问题该问谁。', '排班由值班主管负责，今天我带你认识。', '谢谢！如果很急呢？', '直接发消息给我，不要等。'],
  c5: '首批任务', tasks: ['完成培训', '认识团队', '完成第一项工作任务', '向导师提三个问题'],
  cards: [['我的排班在哪里？', '在值班主管处'], ['我的导师是谁？', '在此填写姓名和联系方式'], ['问题报告到哪里？', '在此填写群聊或电话']],
  ask: '第一周过得怎么样？',
};

export const onboarding = defineTemplate(
  { id: 'onboarding', accent: '#7A3E9D', icon: '👋', art: 'welcome', layout: 'magazine', headingFont: 'rubik', bodyFont: 'nunito' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('welcome', w.picture), k.text(w.lead), k.walker('wave', w.waving), k.counters([10, 50, 3], w.numbers)),
    k.chapter(w.c2, k.cards(['heart', 'star', 'users'], w.values), k.quote(w.saying, w.author)),
    k.chapter(w.c3, k.art('team', w.team, 60), k.timeline(w.week)),
    k.chapter(w.c4, k.dialogue(w.names, w.talk)),
    k.chapter(w.c5, k.list(w.tasks, 'check'), k.cardsToTurn(w.cards), k.reaction(w.ask)),
  ],
);
