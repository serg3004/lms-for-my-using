import { LONGREAD_SCHEMA_VERSION } from './longread-blocks.js';
import type { TemplateChapter, TemplateContent, TemplateLanguage } from './longread-template-content.js';

/**
 * PR 598: the ready-made longread templates of the platform. They are data in the code (no table, no files): the same on every
 * installation, shown in the language of the author's screen, and every text is a prompt that the author replaces with their own.
 */
type Part = { title: string; text: string; items: [string, string, string] };
type Words = { name: string; description: string; parts: [Part, Part, Part]; closing: { title: string; text: string; tip: string } };
export type BuiltInTemplate = { id: string; accent: string; icon: string; words: Record<TemplateLanguage, Words> };

export const BUILT_IN_TEMPLATES: BuiltInTemplate[] = [
  {
    id: 'instruction', accent: '#0B5CAD', icon: '🦺',
    words: {
      ru: { name: 'Инструктаж', description: 'Вводный или повторный инструктаж: правила, порядок действий, что делать при нештатной ситуации.', parts: [
        { title: 'О чём этот инструктаж', text: 'Коротко напишите, для кого этот инструктаж и зачем он нужен.', items: ['Кому он обязателен', 'Когда его проходят', 'Сколько времени он занимает'] },
        { title: 'Правила и порядок действий', text: 'Опишите основные правила так, как их нужно выполнять на рабочем месте.', items: ['Правило 1: что делать', 'Правило 2: чего делать нельзя', 'Правило 3: чем пользоваться'] },
        { title: 'Нештатная ситуация', text: 'Опишите, что сделать сотруднику, если что-то пошло не так.', items: ['Первое действие', 'Кому сообщить', 'Куда обратиться за помощью'] },
      ], closing: { title: 'Итоги', text: 'Повторите главное и напомните, где найти этот материал позже.', tip: 'Добавьте тест, чтобы проверить, что правила усвоены.' } },
      en: { name: 'Briefing', description: 'An induction or refresher briefing: rules, the order of actions and what to do when something goes wrong.', parts: [
        { title: 'What this briefing is about', text: 'Say in a few words who this briefing is for and why it matters.', items: ['Who must take it', 'When it is taken', 'How long it takes'] },
        { title: 'Rules and order of actions', text: 'Describe the main rules the way they apply at the workplace.', items: ['Rule 1: what to do', 'Rule 2: what not to do', 'Rule 3: what to use'] },
        { title: 'When something goes wrong', text: 'Describe what an employee does if something goes wrong.', items: ['The first action', 'Who to tell', 'Where to get help'] },
      ], closing: { title: 'Summary', text: 'Repeat the main points and say where to find this material later.', tip: 'Add a test to check that the rules are understood.' } },
      kk: { name: 'Нұсқаулық', description: 'Кіріспе немесе қайталама нұсқаулық: ережелер, әрекет тәртібі, күтпеген жағдайда не істеу керек.', parts: [
        { title: 'Бұл нұсқаулық не туралы', text: 'Нұсқаулық кімге арналғанын және не үшін қажет екенін қысқаша жазыңыз.', items: ['Кімге міндетті', 'Қашан өтіледі', 'Қанша уақыт алады'] },
        { title: 'Ережелер және әрекет тәртібі', text: 'Негізгі ережелерді жұмыс орнында қалай орындау керек екенін сипаттаңыз.', items: ['1-ереже: не істеу керек', '2-ереже: не істеуге болмайды', '3-ереже: нені пайдалану керек'] },
        { title: 'Күтпеген жағдай', text: 'Бірдеңе дұрыс болмаса, қызметкер не істеу керек екенін сипаттаңыз.', items: ['Бірінші әрекет', 'Кімге хабарлау керек', 'Көмекке қайда жүгіну керек'] },
      ], closing: { title: 'Қорытынды', text: 'Негізгісін қайталаңыз және бұл материалды кейін қайдан табуға болатынын айтыңыз.', tip: 'Ережелердің меңгерілгенін тексеру үшін тест қосыңыз.' } },
      zh: { name: '安全须知', description: '入职或复训须知：规则、行动顺序，以及出现异常时该怎么做。', parts: [
        { title: '本须知讲什么', text: '请简要写明这份须知面向谁，为什么重要。', items: ['谁必须学习', '何时学习', '需要多长时间'] },
        { title: '规则与行动顺序', text: '请按工作岗位上的实际做法说明主要规则。', items: ['规则1：应该做什么', '规则2：不能做什么', '规则3：使用什么'] },
        { title: '出现异常时', text: '请说明员工遇到问题时该怎么办。', items: ['第一步', '向谁报告', '到哪里求助'] },
      ], closing: { title: '小结', text: '重复要点，并告诉大家以后在哪里可以再次找到本材料。', tip: '可以添加测试，检查规则是否已掌握。' } },
    },
  },
  {
    id: 'regulation', accent: '#1B6B3A', icon: '📋',
    words: {
      ru: { name: 'Регламент', description: 'Описание процесса: где он применяется, кто за что отвечает, порядок шагов и документы.', parts: [
        { title: 'Назначение и область применения', text: 'Опишите, для какого процесса этот регламент и где он действует.', items: ['Цель регламента', 'Где он применяется', 'На кого распространяется'] },
        { title: 'Роли и ответственность', text: 'Укажите, кто и за что отвечает в этом процессе.', items: ['Исполнитель', 'Руководитель', 'Контролирующее лицо'] },
        { title: 'Порядок выполнения', text: 'Опишите шаги по порядку, чтобы по ним можно было работать.', items: ['Шаг 1', 'Шаг 2', 'Шаг 3'] },
      ], closing: { title: 'Контроль и документы', text: 'Укажите, как проверяется выполнение и какие документы оформляются.', tip: 'Приложите форму или образец документа к материалу.' } },
      en: { name: 'Procedure', description: 'A description of a process: where it applies, who is responsible for what, the order of steps and the documents.', parts: [
        { title: 'Purpose and scope', text: 'Describe which process this procedure is for and where it applies.', items: ['The aim of the procedure', 'Where it applies', 'Who it covers'] },
        { title: 'Roles and responsibility', text: 'Say who is responsible for what in this process.', items: ['The person doing the work', 'The manager', 'The person who checks'] },
        { title: 'Order of work', text: 'Describe the steps in order so people can work from them.', items: ['Step 1', 'Step 2', 'Step 3'] },
      ], closing: { title: 'Checks and documents', text: 'Say how the work is checked and which documents are filled in.', tip: 'Attach a form or a sample document to the material.' } },
      kk: { name: 'Регламент', description: 'Процесті сипаттау: қайда қолданылады, кім не үшін жауапты, қадамдар тәртібі және құжаттар.', parts: [
        { title: 'Мақсаты және қолдану аясы', text: 'Регламент қай процеске арналғанын және қайда қолданылатынын сипаттаңыз.', items: ['Регламенттің мақсаты', 'Қайда қолданылады', 'Кімге қатысты'] },
        { title: 'Рөлдер және жауапкершілік', text: 'Бұл процесте кім не үшін жауапты екенін көрсетіңіз.', items: ['Орындаушы', 'Басшы', 'Бақылаушы тұлға'] },
        { title: 'Орындау тәртібі', text: 'Қадамдарды ретімен сипаттаңыз, сонда олар бойынша жұмыс істеуге болады.', items: ['1-қадам', '2-қадам', '3-қадам'] },
      ], closing: { title: 'Бақылау және құжаттар', text: 'Орындалуы қалай тексерілетінін және қандай құжаттар рәсімделетінін көрсетіңіз.', tip: 'Материалға құжат нысанын немесе үлгісін тіркеңіз.' } },
      zh: { name: '工作规程', description: '流程说明：适用范围、各方职责、步骤顺序和相关文件。', parts: [
        { title: '目的和适用范围', text: '请说明本规程针对哪个流程，在哪里适用。', items: ['规程的目的', '适用地点', '适用对象'] },
        { title: '角色与职责', text: '请写明在这个流程中谁负责什么。', items: ['执行人', '负责人', '检查人'] },
        { title: '执行顺序', text: '请按顺序写出步骤，便于照着操作。', items: ['步骤1', '步骤2', '步骤3'] },
      ], closing: { title: '检查与文件', text: '请说明如何检查执行情况，以及需要填写哪些文件。', tip: '可以把表格或文件样例附在材料中。' } },
    },
  },
  {
    id: 'onboarding', accent: '#7A3E9D', icon: '👋',
    words: {
      ru: { name: 'Онбординг', description: 'Первые дни нового сотрудника: знакомство с компанией, командой и первыми задачами.', parts: [
        { title: 'Добро пожаловать', text: 'Тепло поприветствуйте нового сотрудника и расскажите, как устроена компания.', items: ['Чем мы занимаемся', 'Наши ценности', 'Как устроен рабочий день'] },
        { title: 'Ваши первые дни', text: 'Расскажите, что будет в первую неделю и чего ждать от адаптации.', items: ['День 1: знакомство', 'День 2: рабочее место', 'Неделя 1: первые задачи'] },
        { title: 'С кем вы будете работать', text: 'Представьте команду и тех, к кому можно обратиться с вопросом.', items: ['Руководитель', 'Наставник', 'Коллеги по команде'] },
      ], closing: { title: 'Первые задачи', text: 'Назовите первые задачи и покажите, как понять, что всё идёт хорошо.', tip: 'Добавьте чек-лист адаптации, чтобы сотрудник отмечал пройденное.' } },
      en: { name: 'Onboarding', description: 'The first days of a new employee: meeting the company, the team and the first tasks.', parts: [
        { title: 'Welcome', text: 'Welcome the new employee warmly and explain how the company works.', items: ['What we do', 'Our values', 'How a working day goes'] },
        { title: 'Your first days', text: 'Explain what the first week looks like and what to expect from the adaptation.', items: ['Day 1: getting to know us', 'Day 2: your workplace', 'Week 1: first tasks'] },
        { title: 'Who you will work with', text: 'Introduce the team and the people to ask when there is a question.', items: ['Your manager', 'Your mentor', 'Teammates'] },
      ], closing: { title: 'First tasks', text: 'Name the first tasks and show how to tell that things are going well.', tip: 'Add an adaptation checklist so the employee can tick off what is done.' } },
      kk: { name: 'Онбординг', description: 'Жаңа қызметкердің алғашқы күндері: компаниямен, командамен және алғашқы тапсырмалармен танысу.', parts: [
        { title: 'Қош келдіңіз', text: 'Жаңа қызметкерді жылы қарсы алып, компанияның қалай жұмыс істейтінін айтыңыз.', items: ['Біз немен айналысамыз', 'Біздің құндылықтарымыз', 'Жұмыс күні қалай өтеді'] },
        { title: 'Алғашқы күндеріңіз', text: 'Бірінші аптада не болатынын және бейімделуден не күтуге болатынын айтыңыз.', items: ['1-күн: танысу', '2-күн: жұмыс орны', '1-апта: алғашқы тапсырмалар'] },
        { title: 'Кіммен жұмыс істейсіз', text: 'Команданы және сұрақ туындағанда кімге жүгінуге болатынын таныстырыңыз.', items: ['Басшы', 'Тәлімгер', 'Команда әріптестері'] },
      ], closing: { title: 'Алғашқы тапсырмалар', text: 'Алғашқы тапсырмаларды атап, бәрі жақсы жүріп жатқанын қалай білуге болатынын көрсетіңіз.', tip: 'Қызметкер орындалғанын белгілеу үшін бейімделу чек-парағын қосыңыз.' } },
      zh: { name: '入职引导', description: '新员工的最初几天：认识公司、团队和第一批任务。', parts: [
        { title: '欢迎加入', text: '热情欢迎新员工，并介绍公司的运作方式。', items: ['我们做什么', '我们的价值观', '一个工作日是怎样的'] },
        { title: '您的最初几天', text: '说明第一周的安排，以及适应期会是什么样子。', items: ['第1天：认识大家', '第2天：工作岗位', '第1周：第一批任务'] },
        { title: '您将与谁共事', text: '介绍团队，以及有问题时可以找谁。', items: ['直属主管', '导师', '团队同事'] },
      ], closing: { title: '第一批任务', text: '列出第一批任务，并说明如何判断进展顺利。', tip: '可以添加适应期清单，让员工勾选已完成的事项。' } },
    },
  },
  {
    id: 'case', accent: '#A34100', icon: '🔎',
    words: {
      ru: { name: 'Разбор случая', description: 'Разбор реального случая: что произошло, где ошибка, как поступить правильно и какие выводы сделать.', parts: [
        { title: 'Ситуация', text: 'Опишите случай: где, когда и что произошло. Без имён и лишних подробностей.', items: ['Где это было', 'Что делал сотрудник', 'Чем всё закончилось'] },
        { title: 'Что пошло не так', text: 'Покажите, в какой момент и почему случилась ошибка.', items: ['Причина 1', 'Причина 2', 'Что можно было заметить раньше'] },
        { title: 'Как поступить правильно', text: 'Опишите правильный порядок действий в такой ситуации.', items: ['Шаг 1', 'Шаг 2', 'Шаг 3'] },
      ], closing: { title: 'Выводы', text: 'Сформулируйте главный вывод и правило, которое стоит запомнить.', tip: 'Добавьте вопрос для обсуждения или тест на понимание случая.' } },
      en: { name: 'Case study', description: 'A review of a real case: what happened, where the mistake was, what is right and what to take away.', parts: [
        { title: 'The situation', text: 'Describe the case: where, when and what happened. No names and no needless detail.', items: ['Where it happened', 'What the employee was doing', 'How it ended'] },
        { title: 'What went wrong', text: 'Show at what point and why the mistake happened.', items: ['Cause 1', 'Cause 2', 'What could have been noticed earlier'] },
        { title: 'What to do instead', text: 'Describe the right order of actions in such a situation.', items: ['Step 1', 'Step 2', 'Step 3'] },
      ], closing: { title: 'Conclusions', text: 'State the main conclusion and the rule worth remembering.', tip: 'Add a question for discussion or a test on understanding the case.' } },
      kk: { name: 'Жағдайды талдау', description: 'Нақты жағдайды талдау: не болды, қате қайда, қалай дұрыс әрекет ету керек және қандай қорытынды жасау керек.', parts: [
        { title: 'Жағдай', text: 'Жағдайды сипаттаңыз: қайда, қашан және не болды. Есімсіз және артық егжей-тегжейсіз.', items: ['Бұл қайда болды', 'Қызметкер не істеді', 'Қалай аяқталды'] },
        { title: 'Не дұрыс болмады', text: 'Қате қай сәтте және неге болғанын көрсетіңіз.', items: ['1-себеп', '2-себеп', 'Нені ертерек байқауға болар еді'] },
        { title: 'Қалай дұрыс әрекет ету керек', text: 'Мұндай жағдайдағы дұрыс әрекет тәртібін сипаттаңыз.', items: ['1-қадам', '2-қадам', '3-қадам'] },
      ], closing: { title: 'Қорытындылар', text: 'Негізгі қорытындыны және есте сақтауға тұрарлық ережені тұжырымдаңыз.', tip: 'Талқылауға арналған сұрақ немесе жағдайды түсінуге арналған тест қосыңыз.' } },
      zh: { name: '案例分析', description: '分析一个真实案例：发生了什么，错在哪里，怎样做才对，应吸取什么教训。', parts: [
        { title: '情况', text: '请描述案例：在哪里、何时、发生了什么。不写姓名，不写多余细节。', items: ['发生在哪里', '员工当时在做什么', '结果如何'] },
        { title: '哪里出了问题', text: '请说明错误在哪个环节、为什么发生。', items: ['原因1', '原因2', '本可以更早发现的迹象'] },
        { title: '正确的做法', text: '请说明在这种情况下正确的操作顺序。', items: ['步骤1', '步骤2', '步骤3'] },
      ], closing: { title: '结论', text: '请写出主要结论和值得记住的规则。', tip: '可以添加讨论问题，或检查是否理解案例的测试。' } },
    },
  },
];

const runs = (text: string) => [{ text }];
const block = (type: string, content: object) => ({ type, schemaVersion: LONGREAD_SCHEMA_VERSION, title: null, hidden: false, content });

export function builtInContent(template: BuiltInTemplate, language: TemplateLanguage): TemplateContent {
  const words = template.words[language];
  const chapters: TemplateChapter[] = [
    ...words.parts.map((part) => ({
      title: part.title, hidden: false,
      blocks: [
        block('paragraph', { runs: runs(part.text) }),
        block('list', { ordered: false, items: part.items.map((item) => ({ level: 1, runs: runs(item) })) }),
      ],
    })),
    { title: words.closing.title, hidden: false, blocks: [block('paragraph', { runs: runs(words.closing.text) }), block('note', { runs: runs(words.closing.tip), tone: 'info' })] },
  ];
  return {
    settings: { readingOrder: 'free', requiredChapters: 0, tableOfContents: 'expanded', direction: 'ltr', allowCopy: true, allowPrint: false, theme: { accent: template.accent, headingFont: { kind: 'preset', preset: 'system' }, bodyFont: { kind: 'preset', preset: 'system' } } },
    chapters: chapters as TemplateChapter[],
  };
}

export const builtInId = (template: BuiltInTemplate) => `builtin:${template.id}`;
export const findBuiltIn = (id: string) => BUILT_IN_TEMPLATES.find((template) => builtInId(template) === id);
