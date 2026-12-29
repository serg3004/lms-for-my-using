import { defineTemplate } from './define.js';

const ru = {
  name: 'Работа с клиентом', description: 'Этапы разговора, пример диалога, ответы на возражения и стандарты общения.',
  c1: 'Зачем нам стандарты', picture: 'Сотрудник поддержки на связи', lead: 'Напишите, кто ваш клиент и что для него важно.',
  goals: [['сек', 'приветствие (пример)'], ['%', 'решено с первого раза (пример)'], ['из 5', 'оценка клиентов (пример)']],
  c2: 'Этапы разговора', stages: [['Приветствие', 'Поздороваться и назвать себя'], ['Вопросы', 'Понять, что нужно'], ['Предложение', 'Подобрать решение'], ['Возражения', 'Выслушать и ответить'], ['Завершение', 'Договориться и поблагодарить']],
  c3: 'Пример разговора', names: ['Клиент', 'Сотрудник'], talk: ['Я заказывал на прошлой неделе, а заказ так и не пришёл.', 'Понимаю, это неприятно. Назовите номер заказа, я проверю прямо сейчас.', 'Вот он. Мне нужно получить до пятницы.', 'Вижу задержку на складе. Отправим сегодня, и я пришлю вам номер для отслеживания.', 'Хорошо, спасибо.'],
  tip: 'Сначала признайте проблему клиента, потом предлагайте решение.',
  c4: 'Возражения', objections: [['«Дорого»', 'Уточнить, с чем сравнивают, и показать пользу'], ['«Я подумаю»', 'Спросить, что осталось неясным'], ['«У других лучше»', 'Узнать, что именно важно, и сравнить честно']],
  hard: [['Клиент повышает голос', 'Говорите спокойнее, не перебивайте, повторите суть.'], ['Вы не знаете ответа', 'Скажите, что уточните, и назовите срок.'], ['Решить нельзя', 'Объясните причину и предложите другой вариант.']],
  c5: 'Как говорить', words: [['Говорим', 'Не говорим'], ['Сейчас проверю', 'Это не ко мне'], ['Что я могу сделать', 'Это невозможно'], ['Спасибо, что сообщили', 'Вы сами виноваты']],
  rules: [['Слушать', 'Не перебивать клиента'], ['Отвечать', 'Простыми словами'], ['Обещать', 'Только то, что выполнимо']],
  ask: 'Какое возражение вам даётся труднее всего?',
};
const en: typeof ru = {
  name: 'Customer service', description: 'The stages of a conversation, a sample dialogue, answers to objections and ways of speaking.',
  c1: 'Why we have standards', picture: 'A support worker on the line', lead: 'Say who your customer is and what matters to them.',
  goals: [['sec', 'to greet (example)'], ['%', 'solved at once (example)'], ['of 5', 'customer rating (example)']],
  c2: 'Stages of a conversation', stages: [['Greeting', 'Say hello and give your name'], ['Questions', 'Learn what is needed'], ['Offer', 'Find a solution'], ['Objections', 'Listen and answer'], ['Closing', 'Agree and say thank you']],
  c3: 'A sample conversation', names: ['Customer', 'Employee'], talk: ['I ordered last week and it still has not arrived.', 'I understand, that is frustrating. Give me the order number and I will check right now.', 'Here it is. I need it by Friday.', 'I see a delay at the warehouse. We will send it today and I will give you a tracking number.', 'All right, thank you.'],
  tip: 'First acknowledge the customer’s problem, then offer a solution.',
  c4: 'Objections', objections: [['“It is expensive”', 'Ask what they compare with and show the benefit'], ['“I will think about it”', 'Ask what is still unclear'], ['“Others are better”', 'Learn what matters and compare honestly']],
  hard: [['The customer raises their voice', 'Speak calmly, do not interrupt, repeat the point.'], ['You do not know the answer', 'Say you will find out and name a time.'], ['It cannot be solved', 'Explain why and offer another way.']],
  c5: 'How we speak', words: [['We say', 'We do not say'], ['Let me check', 'That is not my job'], ['What I can do is', 'That is impossible'], ['Thank you for telling us', 'It is your own fault']],
  rules: [['Listen', 'Do not interrupt'], ['Answer', 'In plain words'], ['Promise', 'Only what can be done']],
  ask: 'Which objection is hardest for you?',
};
const kk: typeof ru = {
  name: 'Клиентпен жұмыс', description: 'Әңгіме кезеңдері, диалог үлгісі, қарсылықтарға жауап және сөйлесу стандарттары.',
  c1: 'Стандарттар не үшін', picture: 'Байланыстағы қолдау қызметкері', lead: 'Клиентіңіз кім және оған не маңызды екенін жазыңыз.',
  goals: [['сек', 'амандасу (мысал)'], ['%', 'бірден шешілді (мысал)'], ['/5', 'клиент бағасы (мысал)']],
  c2: 'Әңгіме кезеңдері', stages: [['Амандасу', 'Сәлемдесіп, өзіңізді таныстырыңыз'], ['Сұрақтар', 'Не керек екенін түсіну'], ['Ұсыныс', 'Шешім табу'], ['Қарсылық', 'Тыңдап, жауап беру'], ['Аяқтау', 'Келісіп, алғыс айту']],
  c3: 'Әңгіме үлгісі', names: ['Клиент', 'Қызметкер'], talk: ['Өткен аптада тапсырыс бердім, әлі келмеді.', 'Түсінемін, бұл жағымсыз. Тапсырыс нөмірін айтыңыз, қазір тексеремін.', 'Міне. Маған жұмаға дейін керек.', 'Қоймада кідіріс бар екен. Бүгін жібереміз, бақылау нөмірін беремін.', 'Жақсы, рақмет.'],
  tip: 'Алдымен клиенттің мәселесін мойындаңыз, содан кейін шешім ұсыныңыз.',
  c4: 'Қарсылықтар', objections: [['«Қымбат»', 'Немен салыстыратынын біліп, пайдасын көрсетіңіз'], ['«Ойланамын»', 'Не түсініксіз қалғанын сұраңыз'], ['«Басқаларда жақсы»', 'Не маңызды екенін біліп, адал салыстырыңыз']],
  hard: [['Клиент дауыс көтереді', 'Сабырлы сөйлеңіз, бөлмеңіз, мәнін қайталаңыз.'], ['Жауабын білмейсіз', 'Нақтылайтыныңызды айтып, мерзім атаңыз.'], ['Шешу мүмкін емес', 'Себебін түсіндіріп, басқа жол ұсыныңыз.']],
  c5: 'Қалай сөйлейміз', words: [['Айтамыз', 'Айтпаймыз'], ['Қазір тексеремін', 'Бұл менің жұмысым емес'], ['Мен мынаны істей аламын', 'Бұл мүмкін емес'], ['Айтқаныңызға рақмет', 'Өзіңіз кінәлісіз']],
  rules: [['Тыңдау', 'Клиентті бөлмеу'], ['Жауап беру', 'Қарапайым сөзбен'], ['Уәде беру', 'Тек орындалатынды']],
  ask: 'Қай қарсылық сізге қиынырақ?',
};
const zh: typeof ru = {
  name: '客户服务', description: '对话阶段、示例对话、应对异议和沟通规范。',
  c1: '为什么需要规范', picture: '在线的客服人员', lead: '请写明你的客户是谁，他们看重什么。',
  goals: [['秒', '问候时间（示例）'], ['%', '一次解决（示例）'], ['分', '客户评分，满分5（示例）']],
  c2: '对话阶段', stages: [['问候', '打招呼并报上姓名'], ['提问', '弄清需要什么'], ['方案', '给出解决办法'], ['异议', '倾听并回应'], ['结束', '达成一致并致谢']],
  c3: '示例对话', names: ['客户', '员工'], talk: ['我上周下的单，到现在还没到。', '理解，这确实让人着急。请告诉我订单号，我马上查。', '给你。我周五前必须收到。', '仓库有延误。今天发出，我会把物流单号发给你。', '好的，谢谢。'],
  tip: '先认可客户的问题，再提出解决办法。',
  c4: '应对异议', objections: [['“太贵了”', '问清对比对象，说明价值'], ['“我考虑一下”', '询问还有什么不清楚'], ['“别家更好”', '了解看重什么并如实比较']],
  hard: [['客户提高嗓门', '语气平和，不打断，复述要点。'], ['你不知道答案', '说明会去确认并给出时间。'], ['无法解决', '解释原因并给出其他办法。']],
  c5: '我们怎么说', words: [['这样说', '不这样说'], ['我马上查一下', '这不归我管'], ['我能为您做的是', '这不可能'], ['谢谢您告诉我们', '是您自己的问题']],
  rules: [['倾听', '不打断客户'], ['回答', '用简单的话'], ['承诺', '只承诺做得到的']],
  ask: '哪种异议对你最难？',
};

export const service = defineTemplate(
  { id: 'service', accent: '#0F766E', icon: '🤝', art: 'support', layout: 'magazine', headingFont: 'manrope', bodyFont: 'manrope' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('support', w.picture), k.text(w.lead), k.counters([10, 80, 5], w.goals)),
    k.chapter(w.c2, k.diagram('cycle', w.stages)),
    k.chapter(w.c3, k.dialogue(w.names, w.talk), k.note(w.tip, 'success')),
    k.chapter(w.c4, k.cardsToTurn(w.objections), k.accordion(w.hard)),
    k.chapter(w.c5, k.table(w.words), k.cards(['chat', 'bulb', 'check'], w.rules), k.reaction(w.ask)),
  ],
);
