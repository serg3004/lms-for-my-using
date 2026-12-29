import { defineTemplate } from './define.js';

const ru = {
  name: 'Разбор случая', description: 'Реальный случай: что произошло, где ошибка, как правильно и какие выводы.',
  c1: 'Ситуация', picture: 'Склад с коробками', lead: 'Опишите случай: где, когда и что произошло. Без имён и лишних подробностей.',
  facts: [['Где', 'Участок или отдел'], ['Кто участвовал', 'Роли, без имён'], ['Когда', 'Смена и время']],
  c2: 'Что произошло', events: [['09:00', 'Начало смены', 'Сотрудник получил задачу.'], ['10:15', 'Отклонение', 'Один шаг пропустили, чтобы успеть.'], ['10:20', 'Происшествие', 'Опишите, что случилось.'], ['10:30', 'Реакция', 'Что сделали сразу после.']],
  names: ['Руководитель', 'Сотрудник'], talk: ['Что происходило перед этим?', 'Торопился закончить до обеда и не проверил.', 'Что помогло бы остановиться?', 'Короткая проверка перед началом.'],
  c3: 'Где ошибка', loop: [['Спешка', 'Нужно успеть'], ['Пропуск шага', 'Проверку отложили'], ['Ошибка', 'Случилось происшествие'], ['Переделка', 'Времени стало ещё меньше']], ask: 'Бывало ли такое у вас?',
  c4: 'Как правильно', right: [['Остановиться', 'Оценить задачу'], ['Проверить', 'Пройти все шаги'], ['Спросить', 'Если есть сомнение'], ['Сделать', 'Без пропусков']],
  change: [['Было', 'Нужно'], ['Начали без проверки', 'Проверка перед началом'], ['Промолчали о проблеме', 'Сразу сообщить'], ['Спешили', 'Согласовать срок']],
  c5: 'Выводы', saying: 'Пропущенная проверка не экономит время.', author: 'Главный вывод',
  discuss: [['Что можно было заметить раньше?', 'Обсудите в команде и запишите ответ.'], ['Что изменить в порядке работы?', 'Предложите одно изменение.'], ['Кто это сделает и когда?', 'Назначьте ответственного и срок.']],
  rule: 'Запомните правило: сомневаешься — остановись и спроси.',
};
const en: typeof ru = {
  name: 'Case study', description: 'A real case: what happened, where the mistake was, what is right and what to take away.',
  c1: 'The situation', picture: 'A warehouse with boxes', lead: 'Describe the case: where, when and what happened. No names and no needless detail.',
  facts: [['Where', 'Area or department'], ['Who took part', 'Roles, no names'], ['When', 'Shift and time']],
  c2: 'What happened', events: [['09:00', 'Shift starts', 'The employee got the task.'], ['10:15', 'A deviation', 'One step was skipped to save time.'], ['10:20', 'The incident', 'Describe what happened.'], ['10:30', 'The reaction', 'What was done right after.']],
  names: ['Manager', 'Employee'], talk: ['What was going on just before?', 'I was hurrying to finish before lunch and did not check.', 'What would have made you stop?', 'A short check before starting.'],
  c3: 'Where the mistake was', loop: [['Hurry', 'Must make it in time'], ['Skipped step', 'The check was put off'], ['Mistake', 'The incident happened'], ['Rework', 'Even less time left']], ask: 'Has this happened to you?',
  c4: 'What to do instead', right: [['Stop', 'Size up the task'], ['Check', 'Go through every step'], ['Ask', 'When in doubt'], ['Do it', 'Without skipping']],
  change: [['Was', 'Should be'], ['Started without a check', 'A check before starting'], ['Kept quiet about the problem', 'Report at once'], ['Rushed', 'Agree on the deadline']],
  c5: 'Conclusions', saying: 'A skipped check saves no time.', author: 'The main conclusion',
  discuss: [['What could have been noticed earlier?', 'Discuss as a team and write the answer down.'], ['What should change in the way we work?', 'Suggest one change.'], ['Who does it and by when?', 'Name a person and a date.']],
  rule: 'Remember the rule: in doubt, stop and ask.',
};
const kk: typeof ru = {
  name: 'Жағдайды талдау', description: 'Нақты жағдай: не болды, қате қайда, дұрысы қандай және қандай қорытынды.',
  c1: 'Жағдай', picture: 'Қораптары бар қойма', lead: 'Жағдайды сипаттаңыз: қайда, қашан және не болды. Есімсіз және артық егжей-тегжейсіз.',
  facts: [['Қайда', 'Учаске немесе бөлім'], ['Кім қатысты', 'Рөлдер, есімсіз'], ['Қашан', 'Ауысым мен уақыт']],
  c2: 'Не болды', events: [['09:00', 'Ауысым басталды', 'Қызметкер тапсырма алды.'], ['10:15', 'Ауытқу', 'Үлгеру үшін бір қадам қалдырылды.'], ['10:20', 'Оқиға', 'Не болғанын сипаттаңыз.'], ['10:30', 'Әрекет', 'Бірден не істелді.']],
  names: ['Басшы', 'Қызметкер'], talk: ['Оның алдында не болып жатты?', 'Түскі асқа дейін бітіруге асықтым, тексермедім.', 'Тоқтауға не көмектесер еді?', 'Бастамас бұрын қысқа тексеру.'],
  c3: 'Қате қайда', loop: [['Асығыстық', 'Үлгеру керек'], ['Қадам қалдыру', 'Тексеру кейінге қалды'], ['Қате', 'Оқиға болды'], ['Қайта істеу', 'Уақыт одан да азайды']], ask: 'Сізде мұндай болды ма?',
  c4: 'Дұрысы қандай', right: [['Тоқтау', 'Тапсырманы бағалау'], ['Тексеру', 'Барлық қадамнан өту'], ['Сұрау', 'Күмән болса'], ['Орындау', 'Қалдырмай']],
  change: [['Болды', 'Болуы керек'], ['Тексерусіз бастады', 'Бастамас бұрын тексеру'], ['Мәселені айтпады', 'Бірден хабарлау'], ['Асықты', 'Мерзімді келісу']],
  c5: 'Қорытындылар', saying: 'Қалдырылған тексеру уақыт үнемдемейді.', author: 'Негізгі қорытынды',
  discuss: [['Нені ертерек байқауға болар еді?', 'Командамен талқылап, жауапты жазыңыз.'], ['Жұмыс тәртібінде нені өзгерту керек?', 'Бір өзгеріс ұсыныңыз.'], ['Кім және қашан істейді?', 'Жауапты адам мен мерзім белгілеңіз.']],
  rule: 'Ережені есте сақтаңыз: күмәндансаң, тоқтап сұра.',
};
const zh: typeof ru = {
  name: '案例分析', description: '真实案例：发生了什么、错在哪里、正确做法和结论。',
  c1: '情况', picture: '堆放纸箱的仓库', lead: '请描述案例：在哪里、何时、发生了什么。不写姓名和多余细节。',
  facts: [['地点', '区域或部门'], ['参与者', '只写角色，不写姓名'], ['时间', '班次和时刻']],
  c2: '事情经过', events: [['09:00', '开班', '员工接到任务。'], ['10:15', '出现偏差', '为赶时间跳过了一步。'], ['10:20', '事故', '请描述发生了什么。'], ['10:30', '处置', '事后立即做了什么。']],
  names: ['主管', '员工'], talk: ['事发前是什么情况？', '我急着在午饭前做完，没有检查。', '什么能让你停下来？', '开工前做一次简短检查。'],
  c3: '错在哪里', loop: [['赶工', '必须按时完成'], ['跳过步骤', '检查被推后'], ['失误', '事故发生'], ['返工', '时间更紧']], ask: '你遇到过类似情况吗？',
  c4: '正确做法', right: [['停一停', '评估任务'], ['检查', '走完所有步骤'], ['提问', '有疑问就问'], ['完成', '不跳步']],
  change: [['过去', '应该'], ['未检查就开工', '开工前检查'], ['问题没有上报', '立即上报'], ['赶工', '协商期限']],
  c5: '结论', saying: '跳过检查并不能节省时间。', author: '主要结论',
  discuss: [['本可以更早发现什么？', '团队讨论并记录答案。'], ['工作流程要改什么？', '提出一项改进。'], ['谁在什么时候完成？', '指定负责人和日期。']],
  rule: '记住：有疑问，先停下来问。',
};

export const caseStudy = defineTemplate(
  { id: 'case', accent: '#A34100', icon: '🔎', art: 'warehouse', layout: 'focus', headingFont: 'literata', bodyFont: 'literata' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('warehouse', w.picture), k.text(w.lead), k.cards(['pin', 'user', 'clock'], w.facts)),
    k.chapter(w.c2, k.timeline(w.events), k.dialogue(w.names, w.talk)),
    k.chapter(w.c3, k.diagram('cycle', w.loop), k.reaction(w.ask)),
    k.chapter(w.c4, k.diagram('process', w.right), k.table(w.change)),
    k.chapter(w.c5, k.quote(w.saying, w.author), k.accordion(w.discuss), k.note(w.rule, 'success')),
  ],
);
