import { defineTemplate } from './define.js';

const ru = {
  name: 'Инструктаж', description: 'Вводный или повторный инструктаж: правила, порядок действий, нештатная ситуация и самопроверка.',
  c1: 'О чём этот инструктаж', picture: 'Защитная каска и знаки безопасности', lead: 'Коротко напишите, для кого этот инструктаж и зачем он нужен.',
  who: [['Кому обязателен', 'Новые и переведённые сотрудники'], ['Когда проходить', 'До начала работы и далее раз в полгода'], ['Сколько времени', 'Около 15 минут']],
  c2: 'Правила', rulesTitle: 'Что выполнять всегда', rules: ['Наденьте положенную защиту до начала работы', 'Проверьте инструмент и рабочее место', 'Работайте только по своей задаче'],
  warning: 'Нельзя начинать работу, если защита или инструмент неисправны.',
  c3: 'Порядок действий', steps: [['Подготовка', 'Осмотрите место работы'], ['Проверка', 'Убедитесь, что всё исправно'], ['Работа', 'Действуйте по инструкции'], ['Завершение', 'Уберите место и инструмент']],
  duties: [['Действие', 'Кто отвечает', 'Когда'], ['Осмотр места', 'Сотрудник', 'Каждую смену'], ['Выдача защиты', 'Руководитель', 'До начала работы'], ['Запись в журнал', 'Ответственный', 'После инструктажа']],
  c4: 'Нештатная ситуация', help: 'Аптечка первой помощи', after: [['Сразу', 'Остановите работу', 'Отключите оборудование, если это безопасно.'], ['1 минута', 'Сообщите', 'Позовите руководителя и тех, кто рядом.'], ['Дальше', 'Помогите', 'Окажите первую помощь и вызовите врача.']],
  saying: 'Лучше остановиться и спросить, чем продолжить и ошибиться.', author: 'Правило нашей команды',
  c5: 'Проверьте себя', questions: [['Что сделать до начала работы?', 'Надеть защиту, осмотреть место и инструмент.'], ['Можно ли работать неисправным инструментом?', 'Нет. Уберите его и сообщите руководителю.'], ['Кому сообщить о происшествии?', 'Своему руководителю, сразу.']],
  cards: [['До работы', 'Защита, осмотр, проверка'], ['Во время работы', 'Только по инструкции'], ['При проблеме', 'Стоп, сообщить, помочь']],
  ask: 'Всё ли понятно в правилах?',
};
const en: typeof ru = {
  name: 'Briefing', description: 'An induction or refresher briefing: rules, the order of actions, what to do when something goes wrong and a self-check.',
  c1: 'What this briefing is about', picture: 'A safety helmet and safety signs', lead: 'Say in a few words who this briefing is for and why it matters.',
  who: [['Who must take it', 'New and transferred employees'], ['When', 'Before starting work, then every six months'], ['How long', 'About 15 minutes']],
  c2: 'Rules', rulesTitle: 'What to do every time', rules: ['Put on the required protection before work', 'Check the tools and the workplace', 'Do only your own task'],
  warning: 'Do not start work while protection or a tool is faulty.',
  c3: 'Order of actions', steps: [['Prepare', 'Look over the workplace'], ['Check', 'Make sure everything works'], ['Work', 'Follow the instruction'], ['Finish', 'Put the place and tools in order']],
  duties: [['Action', 'Who is responsible', 'When'], ['Inspecting the place', 'Employee', 'Every shift'], ['Issuing protection', 'Manager', 'Before work'], ['Journal record', 'Person in charge', 'After the briefing']],
  c4: 'When something goes wrong', help: 'A first aid kit', after: [['At once', 'Stop work', 'Switch the equipment off if it is safe.'], ['1 minute', 'Report', 'Call your manager and people nearby.'], ['Then', 'Help', 'Give first aid and call a doctor.']],
  saying: 'Better to stop and ask than to carry on and get it wrong.', author: 'Our team rule',
  c5: 'Check yourself', questions: [['What do you do before starting?', 'Put on protection, look over the place and the tools.'], ['May you work with a faulty tool?', 'No. Put it aside and tell your manager.'], ['Who do you tell about an incident?', 'Your manager, at once.']],
  cards: [['Before work', 'Protection, look, check'], ['During work', 'Only by the instruction'], ['If there is a problem', 'Stop, report, help']],
  ask: 'Are the rules clear?',
};
const kk: typeof ru = {
  name: 'Нұсқаулық', description: 'Кіріспе немесе қайталама нұсқаулық: ережелер, әрекет тәртібі, күтпеген жағдай және өзін-өзі тексеру.',
  c1: 'Бұл нұсқаулық не туралы', picture: 'Қорғаныс дулығасы мен қауіпсіздік белгілері', lead: 'Нұсқаулық кімге арналғанын және не үшін қажет екенін қысқаша жазыңыз.',
  who: [['Кімге міндетті', 'Жаңа және ауыстырылған қызметкерлер'], ['Қашан өту керек', 'Жұмыс алдында және жарты жылда бір рет'], ['Қанша уақыт', 'Шамамен 15 минут']],
  c2: 'Ережелер', rulesTitle: 'Әрқашан орындалатыны', rules: ['Жұмыс алдында қорғаныс құралдарын киіңіз', 'Құрал мен жұмыс орнын тексеріңіз', 'Тек өз тапсырмаңызды орындаңыз'],
  warning: 'Қорғаныс немесе құрал ақаулы болса, жұмысты бастауға болмайды.',
  c3: 'Әрекет тәртібі', steps: [['Дайындық', 'Жұмыс орнын қарап шығыңыз'], ['Тексеру', 'Бәрі ақаусыз екеніне көз жеткізіңіз'], ['Жұмыс', 'Нұсқаулық бойынша әрекет етіңіз'], ['Аяқтау', 'Орын мен құралды жинаңыз']],
  duties: [['Әрекет', 'Кім жауапты', 'Қашан'], ['Орынды тексеру', 'Қызметкер', 'Әр ауысымда'], ['Қорғаныс беру', 'Басшы', 'Жұмыс алдында'], ['Журналға жазу', 'Жауапты тұлға', 'Нұсқаулықтан кейін']],
  c4: 'Күтпеген жағдай', help: 'Алғашқы көмек қобдишасы', after: [['Бірден', 'Жұмысты тоқтатыңыз', 'Қауіпсіз болса, жабдықты өшіріңіз.'], ['1 минут', 'Хабарлаңыз', 'Басшыны және жаныңыздағыларды шақырыңыз.'], ['Әрі қарай', 'Көмектесіңіз', 'Алғашқы көмек көрсетіп, дәрігер шақырыңыз.']],
  saying: 'Қате жасағанша, тоқтап сұраған дұрыс.', author: 'Біздің команданың ережесі',
  c5: 'Өзіңізді тексеріңіз', questions: [['Жұмыс алдында не істеу керек?', 'Қорғаныс киіп, орын мен құралды қарау.'], ['Ақаулы құралмен жұмыс істеуге бола ма?', 'Жоқ. Оны алып қойып, басшыға хабарлаңыз.'], ['Оқиға туралы кімге хабарлау керек?', 'Басшыңызға, бірден.']],
  cards: [['Жұмыс алдында', 'Қорғаныс, қарау, тексеру'], ['Жұмыс кезінде', 'Тек нұсқаулық бойынша'], ['Мәселе болса', 'Тоқта, хабарла, көмектес']],
  ask: 'Ережелердің бәрі түсінікті ме?',
};
const zh: typeof ru = {
  name: '安全须知', description: '入职或复训须知：规则、行动顺序、异常处理和自测。',
  c1: '本须知讲什么', picture: '安全帽和安全标志', lead: '请简要写明这份须知面向谁，为什么重要。',
  who: [['谁必须学习', '新员工和调岗员工'], ['何时学习', '上岗前，之后每半年一次'], ['需要多久', '约15分钟']],
  c2: '规则', rulesTitle: '每次都要做到', rules: ['开工前穿戴规定的防护用品', '检查工具和工作场所', '只做自己的任务'],
  warning: '防护用品或工具有故障时，不得开工。',
  c3: '行动顺序', steps: [['准备', '查看工作场所'], ['检查', '确认一切完好'], ['作业', '按须知操作'], ['收尾', '整理场地和工具']],
  duties: [['事项', '负责人', '时间'], ['检查场地', '员工', '每个班次'], ['发放防护用品', '主管', '开工前'], ['登记记录', '专人', '培训后']],
  c4: '出现异常时', help: '急救箱', after: [['立即', '停止作业', '在安全的情况下关闭设备。'], ['1分钟内', '报告', '呼叫主管和附近的人。'], ['随后', '救助', '进行急救并呼叫医生。']],
  saying: '宁可停下来问清楚，也不要继续犯错。', author: '团队守则',
  c5: '自测', questions: [['开工前要做什么？', '穿戴防护，检查场地和工具。'], ['可以使用有故障的工具吗？', '不可以。放到一边并告诉主管。'], ['发生意外要告诉谁？', '立即告诉主管。']],
  cards: [['开工前', '防护、查看、检查'], ['作业中', '严格按须知'], ['出现问题', '停止、报告、救助']],
  ask: '规则都清楚了吗？',
};

export const instruction = defineTemplate(
  { id: 'instruction', accent: '#0B5CAD', icon: '🦺', art: 'safety', layout: 'cards', headingFont: 'montserrat', bodyFont: 'inter' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('safety', w.picture, 70), k.text(w.lead), k.cards(['users', 'calendar', 'clock'], w.who)),
    k.chapter(w.c2, k.heading(w.rulesTitle), k.list(w.rules, 'check'), k.note(w.warning, 'warning')),
    k.chapter(w.c3, k.diagram('process', w.steps), k.divider('wave'), k.table(w.duties)),
    k.chapter(w.c4, k.art('firstaid', w.help, 50), k.timeline(w.after), k.quote(w.saying, w.author)),
    k.chapter(w.c5, k.accordion(w.questions), k.cardsToTurn(w.cards), k.reaction(w.ask)),
  ],
);
