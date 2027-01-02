import { randomUUID } from 'node:crypto';

/** The pictures of the sample test: a few drawn shapes, no text, so they look the same on every server. */
export type SampleImages = { extinguisher: string; plan: string; helmet: string };

const file = (fileId: string) => JSON.stringify({ kind: 'file', fileId, caption: '', alt: '' });

export const samplePrefix = 'sample-safety';
export const sampleTitle = 'Безопасность на рабочем месте';
export const samplePolicy = { showFeedback: true, answerVisibility: 'submitted', incorrectAnswer: 'review', multipleAnswerScoring: 'partial' } as const;
export const samplePresentation = { titleScreen: true, finalScreen: 'results' } as const;

const option = (text: string, isCorrect = false) => ({ id: randomUUID(), text, imageUrl: null, isCorrect });
const base = { imageUrl: null, scoringMode: 'all_or_nothing' as const, options: [], definition: null, correctFeedback: null, incorrectFeedback: null, material: null };
const ids = (count: number) => Array.from({ length: count }, () => randomUUID());

function choiceQuestions(images: SampleImages | null) {
  return [
    { ...base, id: randomUUID(), type: 'single_choice' as const, title: 'Пожар', text: 'Вы заметили возгорание. Что нужно сделать в первую очередь?', points: 1,
      material: images ? file(images.extinguisher) : null,
      options: [option('Сообщить о пожаре и начать эвакуацию', true), option('Закончить начатую работу'), option('Открыть все окна для проветривания'), option('Подождать, пока огонь перейдёт на соседнее помещение')],
      correctFeedback: 'Верно: сначала люди, потом имущество.', incorrectFeedback: 'При возгорании сначала сообщают о пожаре и выводят людей.' },
    { ...base, id: randomUUID(), type: 'multiple_choice' as const, title: 'Средства защиты', text: 'Какие средства защиты обязательны на производственном участке?', points: 3, scoringMode: 'proportional_with_penalty' as const,
      options: [option('Каска', true), option('Защитные очки', true), option('Специальная обувь', true), option('Шлёпанцы'), option('Солнцезащитные очки')] },
    { ...base, id: randomUUID(), type: 'true_false' as const, title: 'Эвакуационный выход', text: 'Эвакуационный выход можно временно загромождать, если груз уберут в течение часа.', points: 1,
      definition: { type: 'true_false' as const, correctAnswer: false } },
  ];
}

function matchingQuestion() {
  const signs = ids(4);
  const meanings = ids(5);
  return { ...base, id: randomUUID(), type: 'matching' as const, title: 'Знаки безопасности', text: 'Сопоставьте цвет знака безопасности и его смысл.', points: 2,
      definition: { type: 'matching' as const,
        left: [{ id: signs[0]!, text: 'Красный' }, { id: signs[1]!, text: 'Жёлтый' }, { id: signs[2]!, text: 'Синий' }, { id: signs[3]!, text: 'Зелёный' }],
        right: [{ id: meanings[0]!, text: 'Запрет' }, { id: meanings[1]!, text: 'Предупреждение' }, { id: meanings[2]!, text: 'Предписание' }, { id: meanings[3]!, text: 'Безопасное состояние' }, { id: meanings[4]!, text: 'Реклама' }],
        correctPairs: signs.map((leftId, index) => ({ leftId, rightId: meanings[index]! })) } };
}

function orderingQuestion() {
  const steps = ids(4);
  return { ...base, id: randomUUID(), type: 'ordering' as const, title: 'Первая помощь', text: 'Расставьте действия при оказании первой помощи при порезе по порядку.', points: 2,
      definition: { type: 'ordering' as const,
        items: [{ id: steps[0]!, text: 'Надеть перчатки' }, { id: steps[1]!, text: 'Остановить кровотечение давящей повязкой' }, { id: steps[2]!, text: 'Наложить стерильную повязку' }, { id: steps[3]!, text: 'Вызвать медицинского работника' }],
        correctOrder: steps } };
}

function textQuestions() {
  const blank = randomUUID();
  return [
    { ...base, id: randomUUID(), type: 'fill_blank' as const, title: 'Номер экстренной службы', text: 'Единый номер вызова экстренных служб с мобильного телефона.', points: 1,
      definition: { type: 'fill_blank' as const, blanks: [{ id: blank, acceptedAnswers: ['112'] }], caseSensitive: false, whitespace: 'trim' as const } },
    { ...base, id: randomUUID(), type: 'short_answer' as const, title: 'Инструктаж', text: 'Как называется беседа по технике безопасности, которую проводят с работником при приёме на работу?', points: 1,
      definition: { type: 'short_answer' as const, acceptedAnswers: ['вводный инструктаж', 'инструктаж'], caseSensitive: false, whitespace: 'collapse' as const } },
  ];
}

/** With pictures the extinguisher is dragged onto the plan; without them a plain question stands in. */
function extinguisherQuestion(images: SampleImages | null) {
  const zone = randomUUID();
  const object = randomUUID();
  return images
      ? { ...base, id: randomUUID(), type: 'image_drop' as const, title: 'Огнетушитель на плане', text: 'Перетащите огнетушитель на план цеха туда, где он должен висеть: рядом с выходом.', points: 2,
          definition: { type: 'image_drop' as const, background: file(images.plan), objects: [{ id: object, text: 'Огнетушитель' }], zones: [{ id: zone, shape: 'rect' as const, x: 72, y: 8, width: 22, height: 30 }], correctPairs: [{ zoneId: zone, objectId: object }] } }
      : { ...base, id: randomUUID(), type: 'single_choice' as const, title: 'Огнетушитель', text: 'Где должен находиться огнетушитель?', points: 2,
          options: [option('Рядом с выходом, на видном месте', true), option('В закрытом шкафу'), option('В кладовой на другом этаже')] };
}

function cardSortQuestion(images: SampleImages | null) {
  const categories = ids(2);
  const cards = ids(4);
  return { ...base, id: randomUUID(), type: 'card_sort' as const, title: 'Можно и нельзя', text: 'Разложите действия по группам.', points: 2,
      definition: { type: 'card_sort' as const,
        categories: [{ id: categories[0]!, text: 'Разрешено' }, { id: categories[1]!, text: 'Запрещено' }],
        cards: [
          { id: cards[0]!, text: 'Надеть каску на участке', ...(images ? { image: file(images.helmet) } : {}) },
          { id: cards[1]!, text: 'Курить в складском помещении' },
          { id: cards[2]!, text: 'Сообщить о неисправности оборудования' },
          { id: cards[3]!, text: 'Отключить защитное ограждение станка' },
        ],
        correctPlacements: [{ cardId: cards[0]!, categoryId: categories[0]! }, { cardId: cards[1]!, categoryId: categories[1]! }, { cardId: cards[2]!, categoryId: categories[0]! }, { cardId: cards[3]!, categoryId: categories[1]! }] } };
}

const manualQuestion = () => ({ ...base, id: randomUUID(), type: 'short_answer' as const, title: 'Неисправный провод', text: 'Опишите, как вы поступите, если заметите на рабочем месте оголённый провод. Ответ проверяет преподаватель.', points: 5,
      definition: { type: 'short_answer' as const, acceptedAnswers: [], manualReview: true, caseSensitive: false, whitespace: 'trim' as const } });

/**
 * The sample test "Безопасность на рабочем месте": ten questions, one of every kind, with pictures when the file storage works.
 * Without pictures the two questions that need one are replaced by plain ones, so the test works on any server.
 */
export function buildSampleContent(images: SampleImages | null) {
  const questions = [
    ...choiceQuestions(images),
    matchingQuestion(),
    orderingQuestion(),
    ...textQuestions(),
    extinguisherQuestion(images),
    cardSortQuestion(images),
    manualQuestion(),
  ];
  return {
    settings: {
      title: sampleTitle,
      description: '<p>Короткий тест по охране труда: десять вопросов разных видов. Образец для проверки редактора и прохождения.</p>',
      status: 'published' as const, mode: 'graded' as const, passingScore: 70, maxAttempts: 3, timeLimitMinutes: 20, availableAfterCourseCompletion: false,
      passMessage: '<p>Отлично, вы знаете правила безопасности.</p>', failMessage: '<p>Повторите правила безопасности и пройдите тест ещё раз.</p>',
      showCorrectAnswers: true, randomizeOrder: false, policy: samplePolicy, presentation: samplePresentation,
    },
    questions,
  };
}

const svg = (body: string, width: number, height: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`);

/** Drawn pictures of the sample test (shapes only: no fonts are needed on the server). */
export const sampleSvg = {
  extinguisher: svg('<rect width="480" height="320" fill="#f1f5f9"/><rect x="190" y="90" width="100" height="190" rx="26" fill="#d62828"/><rect x="215" y="60" width="50" height="40" rx="8" fill="#1f2937"/><path d="M265 72 C330 60 350 100 340 150" stroke="#1f2937" stroke-width="10" fill="none" stroke-linecap="round"/><rect x="190" y="150" width="100" height="40" fill="#fde68a"/><circle cx="240" cy="64" r="10" fill="#9ca3af"/>', 480, 320),
  plan: svg('<rect width="640" height="400" fill="#f8fafc"/><rect x="20" y="20" width="600" height="360" fill="none" stroke="#334155" stroke-width="8"/><path d="M220 20 V250 M220 300 V380 M420 20 V150 M420 200 V380 M20 200 H220" stroke="#334155" stroke-width="6"/><rect x="540" y="14" width="70" height="14" fill="#22c55e"/><rect x="60" y="60" width="110" height="80" fill="#cbd5e1"/><rect x="260" y="230" width="120" height="90" fill="#cbd5e1"/><rect x="470" y="230" width="110" height="110" fill="#cbd5e1"/>', 640, 400),
  helmet: svg('<rect width="240" height="180" fill="#f1f5f9"/><path d="M50 120 A70 70 0 0 1 190 120 Z" fill="#facc15"/><rect x="30" y="118" width="180" height="16" rx="8" fill="#eab308"/><rect x="112" y="50" width="16" height="70" fill="#eab308"/>', 240, 180),
};
