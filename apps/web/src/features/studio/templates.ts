import type { ChecklistMaterial, TestMaterial } from './material.js';

/** One phrase in the four languages of the application: Russian, English, Kazakh, Chinese. */
type Phrase = [string, string, string, string];
const languages = ['ru', 'en', 'kk', 'zh'];
const say = (phrase: Phrase, language: string) => phrase[Math.max(0, languages.indexOf(language.slice(0, 2)))]!;

type SheetTemplate = { key: string; name: Phrase; sections: Array<{ title: Phrase; items: Array<{ text: Phrase; photo?: boolean; note?: boolean }> }> };
type Answer = { text: Phrase; right?: boolean };
type QuizTemplate = { key: string; name: Phrase; questions: Array<{ text: Phrase; many?: boolean; answers: Answer[] }> };

const sheets: SheetTemplate[] = [
  { key: 'opening', name: ['Открытие смены', 'Opening the shift', 'Ауысымды ашу', '开班检查'], sections: [
    { title: ['Безопасность', 'Safety', 'Қауіпсіздік', '安全'], items: [
      { text: ['Аварийные выходы свободны', 'Emergency exits are clear', 'Апаттық шығулар бос', '紧急出口畅通'], photo: true },
      { text: ['Огнетушители на месте и опломбированы', 'Fire extinguishers are in place and sealed', 'Өрт сөндіргіштер орнында және пломбаланған', '灭火器就位并铅封'] },
    ] },
    { title: ['Рабочее место', 'Workplace', 'Жұмыс орны', '工作区'], items: [
      { text: ['Свет и оборудование включены', 'Lights and equipment are on', 'Жарық пен жабдық қосылған', '灯光和设备已开启'] },
      { text: ['Зал и касса чистые', 'The hall and the till are clean', 'Зал мен касса таза', '大厅和收银台整洁'], photo: true },
      { text: ['Что не в порядке и кому сообщили', 'What is wrong and who was told', 'Не дұрыс емес және кімге хабарланды', '存在的问题以及已通知谁'], note: true },
    ] },
  ] },
  { key: 'workplace', name: ['Порядок на рабочем месте (5S)', 'Workplace order (5S)', 'Жұмыс орнындағы тәртіп (5S)', '工作区 5S'], sections: [
    { title: ['Сортировка и порядок', 'Sort and set in order', 'Сұрыптау және реттеу', '整理整顿'], items: [
      { text: ['Лишние предметы убраны', 'Unneeded things are removed', 'Артық заттар алынды', '多余物品已清除'], photo: true },
      { text: ['У каждой вещи есть своё место', 'Everything has its own place', 'Әр заттың өз орны бар', '每件物品都有固定位置'] },
    ] },
    { title: ['Чистота', 'Cleanliness', 'Тазалық', '清洁'], items: [
      { text: ['Поверхности вытерты', 'Surfaces are wiped', 'Беттер сүртілді', '台面已擦拭'] },
      { text: ['Замечания и предложения', 'Remarks and suggestions', 'Ескертулер мен ұсыныстар', '意见和建议'], note: true },
    ] },
  ] },
  { key: 'guest', name: ['Обслуживание гостя', 'Guest service', 'Қонаққа қызмет көрсету', '顾客服务'], sections: [
    { title: ['Встреча', 'Greeting', 'Қарсы алу', '迎接'], items: [
      { text: ['Поздоровался в течение полуминуты', 'Greeted within half a minute', 'Жарты минут ішінде амандасты', '半分钟内打招呼'] },
      { text: ['Узнал, что нужно гостю', 'Found out what the guest needs', 'Қонаққа не керек екенін білді', '了解顾客需求'] },
    ] },
    { title: ['Заказ и прощание', 'Order and goodbye', 'Тапсырыс және қоштасу', '下单与道别'], items: [
      { text: ['Повторил заказ вслух', 'Repeated the order aloud', 'Тапсырысты дауыстап қайталады', '复述订单'] },
      { text: ['Поблагодарил и попрощался', 'Thanked and said goodbye', 'Алғыс айтып, қоштасты', '致谢并道别'] },
    ] },
  ] },
];

const yes: Phrase = ['Верно', 'True', 'Дұрыс', '正确'];
const no: Phrase = ['Неверно', 'False', 'Қате', '错误'];
const quizzes: QuizTemplate[] = [
  { key: 'safety', name: ['Инструктаж по безопасности', 'Safety briefing', 'Қауіпсіздік нұсқаулығы', '安全培训'], questions: [
    { text: ['Что сделать первым, если вы увидели пожар?', 'What is the first thing to do when you see a fire?', 'Өртті көрсеңіз, алдымен не істейсіз?', '发现火情首先应做什么？'], answers: [
      { text: ['Сообщить и включить тревогу', 'Raise the alarm and report it', 'Дабыл қағып, хабарлау', '报警并通知他人'], right: true }, { text: ['Собрать свои вещи', 'Collect your things', 'Заттарыңызды жинау', '收拾个人物品'] }, { text: ['Закончить работу', 'Finish your task', 'Жұмысты аяқтау', '先把工作做完'] }] },
    { text: ['Проход к аварийному выходу можно ненадолго занять коробками.', 'Boxes may block the way to an emergency exit for a short while.', 'Апаттық шығуға апаратын жолды аз уақытқа қорапшалармен жабуға болады.', '可以暂时用纸箱占用紧急出口通道。'], answers: [{ text: yes }, { text: no, right: true }] },
    { text: ['Что проверить перед включением оборудования?', 'What to check before switching equipment on?', 'Жабдықты қоспас бұрын нені тексеру керек?', '开启设备前应检查什么？'], many: true, answers: [
      { text: ['Провод и вилка целы', 'Cable and plug are not damaged', 'Сым мен ашасы бүтін', '电线和插头完好'], right: true }, { text: ['Рядом сухо', 'The area is dry', 'Маңайы құрғақ', '周围干燥'], right: true }, { text: ['Есть музыка', 'There is music', 'Музыка бар', '有音乐'] }] },
  ] },
  { key: 'service', name: ['Работа с гостем', 'Working with a guest', 'Қонақпен жұмыс', '接待顾客'], questions: [
    { text: ['Гость недоволен. С чего начать?', 'A guest is unhappy. Where to start?', 'Қонақ риза емес. Неден бастайсыз?', '顾客不满意，首先应怎么做？'], answers: [
      { text: ['Выслушать, не перебивая', 'Listen without interrupting', 'Сөзін бөлмей тыңдау', '耐心倾听不打断'], right: true }, { text: ['Объяснить, что он не прав', 'Explain that the guest is wrong', 'Оның қателескенін түсіндіру', '说明是顾客的错'] }, { text: ['Позвать охрану', 'Call security', 'Күзетті шақыру', '叫保安'] }] },
    { text: ['Заказ стоит повторить вслух.', 'The order should be repeated aloud.', 'Тапсырысты дауыстап қайталаған жөн.', '应当复述订单。'], answers: [{ text: yes, right: true }, { text: no }] },
  ] },
  { key: 'check', name: ['Проверка после обучения', 'Check after training', 'Оқудан кейінгі тексеру', '培训后检查'], questions: [
    { text: ['Где посмотреть правила вашей работы?', 'Where are the rules of your work kept?', 'Жұмысыңыздың ережелерін қайдан көресіз?', '在哪里查看工作规程？'], answers: [
      { text: ['В материалах курса', 'In the course materials', 'Курс материалдарында', '课程资料中'], right: true }, { text: ['Нигде', 'Nowhere', 'Еш жерде', '没有地方'] }] },
    { text: ['Если не уверены, как сделать задачу, что делать?', 'What to do when you are not sure how to do a task?', 'Тапсырманы қалай орындау керегіне сенімді болмасаңыз, не істейсіз?', '不确定如何完成任务时该怎么办？'], answers: [
      { text: ['Спросить наставника', 'Ask your mentor', 'Тәлімгерден сұрау', '向导师请教'], right: true }, { text: ['Сделать наугад', 'Guess', 'Болжаммен жасау', '凭猜测做'] }] },
  ] },
];

export type StudioTemplate<M> = { key: string; name: string; count: number; material: M };

export const checklistTemplates = (language: string): Array<StudioTemplate<ChecklistMaterial>> => sheets.map((sheet) => ({
  key: sheet.key,
  name: say(sheet.name, language),
  count: sheet.sections.reduce((sum, section) => sum + section.items.length, 0),
  material: { format: 'lms-checklist', sections: sheet.sections.map((section) => ({
    title: say(section.title, language),
    items: section.items.map((item) => ({ text: say(item.text, language), points: 10, isRequired: true, photoRequired: !!item.photo, noteRequired: !!item.note })),
  })) },
}));

export const testTemplates = (language: string): Array<StudioTemplate<TestMaterial>> => quizzes.map((quiz) => ({
  key: quiz.key,
  name: say(quiz.name, language),
  count: quiz.questions.length,
  material: { format: 'lms-test', questions: quiz.questions.map((question) => ({
    type: question.many ? 'multiple_choice' : 'single_choice',
    title: say(question.text, language).slice(0, 80), text: say(question.text, language), imageUrl: null, points: 1, definition: null, scoringMode: 'all_or_nothing',
    options: question.answers.map((answer) => ({ text: say(answer.text, language), imageUrl: null, isCorrect: !!answer.right })),
  })) },
}));
