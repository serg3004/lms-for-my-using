import { defineTemplate } from './define.js';

const ru = {
  name: 'Регламент', description: 'Процесс по правилам: область применения, роли, шаги, сроки и документы.',
  c1: 'Назначение и область', picture: 'Папка с документами', lead: 'Опишите, для какого процесса этот регламент и где он действует.',
  scope: [['Цель', 'Один порядок для всех участников'], ['Где действует', 'Во всех подразделениях'], ['Кого касается', 'Исполнители и руководители']],
  c2: 'Роли и ответственность', roles: [['Роль', 'За что отвечает', 'Кому сообщает'], ['Исполнитель', 'Выполняет шаги и фиксирует результат', 'Руководителю'], ['Руководитель', 'Назначает и проверяет', 'Директору'], ['Контролёр', 'Проверяет соблюдение', 'Руководителю']],
  details: [['Исполнитель', 'Получает задачу, выполняет по шагам, отмечает результат.'], ['Руководитель', 'Распределяет задачи и принимает работу.'], ['Контролёр', 'Раз в месяц проверяет записи.']],
  c3: 'Порядок выполнения', steps: [['Заявка', 'Оформить запрос'], ['Проверка', 'Убедиться, что всё заполнено'], ['Согласование', 'Получить решение руководителя'], ['Исполнение', 'Выполнить работу'], ['Отчёт', 'Записать результат']],
  note: 'Шаг нельзя пропускать: следующий начинается после результата предыдущего.',
  c4: 'Сроки и контроль', timeTitle: 'Сроки этапов (пример, замените своими)', days: 'дн.', stages: ['Заявка', 'Проверка', 'Согласование', 'Исполнение'],
  control: ['Руководитель проверяет сроки каждую неделю', 'Отклонения записываются с причиной', 'Раз в квартал регламент пересматривают'],
  c5: 'Документы', docs: [['Форма заявки', 'Где взять и как заполнить.'], ['Лист согласования', 'Кто подписывает и в каком порядке.'], ['Отчёт', 'Что указать и где хранить.']],
  attach: 'Приложите формы и образцы к этому материалу.',
};
const en: typeof ru = {
  name: 'Procedure', description: 'A process by the rules: scope, roles, steps, time limits and documents.',
  c1: 'Purpose and scope', picture: 'A folder with documents', lead: 'Describe which process this procedure is for and where it applies.',
  scope: [['Aim', 'One order for everyone involved'], ['Where it applies', 'In every department'], ['Who it covers', 'Staff and managers']],
  c2: 'Roles and responsibility', roles: [['Role', 'Responsible for', 'Reports to'], ['Performer', 'Does the steps and records the result', 'The manager'], ['Manager', 'Assigns and checks', 'The director'], ['Inspector', 'Checks compliance', 'The manager']],
  details: [['Performer', 'Takes the task, follows the steps, records the result.'], ['Manager', 'Shares out tasks and accepts the work.'], ['Inspector', 'Checks the records once a month.']],
  c3: 'Order of work', steps: [['Request', 'Fill in the request'], ['Check', 'Make sure nothing is missing'], ['Approval', 'Get the manager’s decision'], ['Work', 'Do the job'], ['Report', 'Record the result']],
  note: 'No step may be skipped: the next one starts after the result of the previous one.',
  c4: 'Time limits and control', timeTitle: 'Time per stage (example, use your own)', days: 'days', stages: ['Request', 'Check', 'Approval', 'Work'],
  control: ['The manager checks deadlines every week', 'Deviations are recorded with their cause', 'The procedure is reviewed every quarter'],
  c5: 'Documents', docs: [['Request form', 'Where to get it and how to fill it in.'], ['Approval sheet', 'Who signs and in what order.'], ['Report', 'What to state and where to keep it.']],
  attach: 'Attach the forms and samples to this material.',
};
const kk: typeof ru = {
  name: 'Регламент', description: 'Ереже бойынша процесс: қолдану аясы, рөлдер, қадамдар, мерзімдер және құжаттар.',
  c1: 'Мақсаты және қолдану аясы', picture: 'Құжаттар салынған папка', lead: 'Регламент қай процеске арналғанын және қайда қолданылатынын сипаттаңыз.',
  scope: [['Мақсаты', 'Барлық қатысушыға бір тәртіп'], ['Қайда қолданылады', 'Барлық бөлімшеде'], ['Кімге қатысты', 'Орындаушылар мен басшылар']],
  c2: 'Рөлдер және жауапкершілік', roles: [['Рөл', 'Не үшін жауапты', 'Кімге есеп береді'], ['Орындаушы', 'Қадамдарды орындап, нәтижені жазады', 'Басшыға'], ['Басшы', 'Тағайындайды және тексереді', 'Директорға'], ['Бақылаушы', 'Сақталуын тексереді', 'Басшыға']],
  details: [['Орындаушы', 'Тапсырманы алып, қадаммен орындап, нәтижені белгілейді.'], ['Басшы', 'Тапсырмаларды бөліп, жұмысты қабылдайды.'], ['Бақылаушы', 'Айына бір рет жазбаларды тексереді.']],
  c3: 'Орындау тәртібі', steps: [['Өтінім', 'Сұранысты рәсімдеу'], ['Тексеру', 'Бәрі толтырылғанына көз жеткізу'], ['Келісу', 'Басшының шешімін алу'], ['Орындау', 'Жұмысты атқару'], ['Есеп', 'Нәтижені жазу']],
  note: 'Қадамды аттап өтуге болмайды: келесісі алдыңғының нәтижесінен кейін басталады.',
  c4: 'Мерзімдер және бақылау', timeTitle: 'Кезең мерзімдері (мысал, өзіңіздікін қойыңыз)', days: 'күн', stages: ['Өтінім', 'Тексеру', 'Келісу', 'Орындау'],
  control: ['Басшы мерзімдерді апта сайын тексереді', 'Ауытқулар себебімен жазылады', 'Регламент тоқсан сайын қайта қаралады'],
  c5: 'Құжаттар', docs: [['Өтінім нысаны', 'Қайдан алу және қалай толтыру.'], ['Келісу парағы', 'Кім қандай ретпен қол қояды.'], ['Есеп', 'Не көрсету және қайда сақтау.']],
  attach: 'Нысандар мен үлгілерді осы материалға тіркеңіз.',
};
const zh: typeof ru = {
  name: '工作规程', description: '按规则办事的流程：适用范围、角色、步骤、时限和文件。',
  c1: '目的和适用范围', picture: '装有文件的文件夹', lead: '请说明本规程针对哪个流程，在哪里适用。',
  scope: [['目的', '所有参与者遵循同一流程'], ['适用地点', '所有部门'], ['适用对象', '执行人和主管']],
  c2: '角色与职责', roles: [['角色', '负责事项', '向谁汇报'], ['执行人', '按步骤完成并记录结果', '主管'], ['主管', '分派和检查', '总监'], ['检查人', '检查执行情况', '主管']],
  details: [['执行人', '接受任务，按步骤完成，记录结果。'], ['主管', '分派任务并验收工作。'], ['检查人', '每月检查一次记录。']],
  c3: '执行顺序', steps: [['申请', '填写申请'], ['核对', '确认填写完整'], ['审批', '取得主管决定'], ['执行', '完成工作'], ['报告', '记录结果']],
  note: '任何步骤都不能跳过：上一步有结果后才开始下一步。',
  c4: '时限和检查', timeTitle: '各阶段时限（示例，请替换）', days: '天', stages: ['申请', '核对', '审批', '执行'],
  control: ['主管每周检查时限', '偏差须记录原因', '每季度复审一次规程'],
  c5: '文件', docs: [['申请表', '在哪里领取、如何填写。'], ['会签单', '谁按什么顺序签字。'], ['报告', '写什么、存放在哪里。']],
  attach: '请把表格和样例附在本材料中。',
};

export const regulation = defineTemplate(
  { id: 'regulation', accent: '#1B6B3A', icon: '📋', art: 'documents', layout: 'classic', headingFont: 'merriweather', bodyFont: 'inter' },
  { ru, en, kk, zh },
  (w, k) => [
    k.chapter(w.c1, k.art('documents', w.picture, 60), k.text(w.lead), k.cards(['target', 'pin', 'users'], w.scope)),
    k.chapter(w.c2, k.table(w.roles), k.tabs(w.details)),
    k.chapter(w.c3, k.diagram('process', w.steps), k.note(w.note)),
    k.chapter(w.c4, k.chart('bar', w.timeTitle, w.days, w.stages, [1, 2, 3, 5]), k.list(w.control, 'arrow')),
    k.chapter(w.c5, k.accordion(w.docs), k.divider('dots'), k.note(w.attach, 'success')),
  ],
);
