#!/usr/bin/env node
// Тестовый тест модуля «Тесты»: создаёт в системе тест на 10 вопросов всех основных типов,
// проходит его от имени сотрудника и проверяет начисление баллов, ручную проверку и отчёты.
// С флагом --images добавляет проверку картинок и двух вопросов с картинками (нужно хранилище).
//
//   LMS_API=http://localhost:3000/api/v1 LMS_ORG=<id организации> \
//   LMS_ADMIN_EMAIL=... LMS_ADMIN_PASSWORD=... LMS_LEARNER_EMAIL=... LMS_LEARNER_PASSWORD=... \
//   node scripts/assessment-smoke.mjs [--images] [--delete]
//
// Создаёт данные: используйте тестовые учётные записи. --delete убирает созданный тест в конце.
import { randomUUID as uuid } from 'node:crypto';

const env = (name, fallback) => process.env[name] ?? fallback;
const API = env('LMS_API', 'http://localhost:3000/api/v1');
const ORG = env('LMS_ORG', '10000000-0000-4000-8000-000000000001');
const ADMIN = { email: env('LMS_ADMIN_EMAIL', 'admin@demo.com'), password: env('LMS_ADMIN_PASSWORD', 'Demo1234!') };
const LEARNER = { email: env('LMS_LEARNER_EMAIL', 'learner@demo.com'), password: env('LMS_LEARNER_PASSWORD', 'Demo1234!') };
const withImages = process.argv.includes('--images');
const cleanup = process.argv.includes('--delete');
// Один пиксель PNG: достаточно, чтобы пройти загрузку и показ.
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

const rows = [];
let failed = 0;
function check(name, condition, detail = '') {
  rows.push([condition ? 'ОК  ' : 'СБОЙ', name, condition ? '' : String(detail).slice(0, 300)]);
  if (!condition) failed += 1;
}
const short = (value) => JSON.stringify(value)?.slice(0, 300);

async function login({ email, password }) {
  const response = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId: ORG, email, password }) });
  const body = await response.json().catch(() => ({}));
  if (!body.accessToken) throw new Error(`Вход ${email} не удался (${response.status}): ${short(body)}`);
  return body.accessToken;
}
const client = (token) => async (method, path, body) => {
  const response = await fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body === undefined || body instanceof FormData ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
  const text = await response.text();
  let json = text;
  try { json = JSON.parse(text); } catch { /* не JSON */ }
  return { status: response.status, json, headers: response.headers };
};
const okStatus = (response) => response.status >= 200 && response.status < 300;

async function main() {
  const admin = client(await login(ADMIN));
  const learner = client(await login(LEARNER));
  const learnerId = (await learner('GET', '/auth/me')).json.id;

  const slug = `smoke-${Date.now()}`;
  const policy = { showFeedback: true, answerVisibility: 'submitted', incorrectAnswer: 'review', multipleAnswerScoring: 'partial' };
  const presentation = { titleScreen: true, finalScreen: 'results' };
  const created = await admin('POST', '/assessments', { organizationId: ORG, title: 'Тестовый тест: все типы вопросов', slug, passingScore: 60, maxAttempts: 3, timeLimitMinutes: 30, availableAfterCourseCompletion: false, policy, presentation });
  check('создание отдельного теста', okStatus(created), short(created.json));
  if (!okStatus(created)) return;
  const id = created.json.id;
  const editor = await admin('GET', `/assessments/${id}/editor`);
  check('открытие редактора', editor.status === 200, short(editor.json));

  const option = (text, isCorrect = false) => ({ id: uuid(), text, imageUrl: null, isCorrect });
  const ids = Array.from({ length: 10 }, uuid);
  const left = [uuid(), uuid(), uuid()], right = [uuid(), uuid(), uuid()], order = [uuid(), uuid(), uuid()], blank = uuid();
  const base = { imageUrl: null, scoringMode: 'all_or_nothing', options: [], definition: null };
  const questions = [
    { ...base, id: ids[0], type: 'single_choice', title: 'Один ответ', text: 'Столица Казахстана?', points: 1, options: [option('Астана', true), option('Алматы'), option('Шымкент')], correctFeedback: 'Верно', incorrectFeedback: 'Неверно' },
    { ...base, id: ids[1], type: 'multiple_choice', title: 'Несколько, пропорционально', text: 'Выберите чётные', points: 2, scoringMode: 'proportional', options: [option('2', true), option('3'), option('4', true), option('5')] },
    { ...base, id: ids[2], type: 'multiple_choice', title: 'Несколько, со штрафом', text: 'Выберите простые', points: 2, scoringMode: 'proportional_with_penalty', options: [option('2', true), option('3', true), option('4'), option('9')] },
    { ...base, id: ids[3], type: 'multiple_choice', title: 'Несколько, за элемент', text: 'Выберите фрукты', points: 3, scoringMode: 'per_option', options: [option('Яблоко', true), option('Груша', true), option('Стол')] },
    { ...base, id: ids[4], type: 'true_false', title: 'Верно или неверно', text: 'Земля круглая', points: 1, definition: { type: 'true_false', correctAnswer: true } },
    { ...base, id: ids[5], type: 'matching', title: 'Соответствие', text: 'Соедините животное и звук', points: 2, definition: { type: 'matching', left: [{ id: left[0], text: 'Кошка' }, { id: left[1], text: 'Собака' }, { id: left[2], text: 'Корова' }], right: [{ id: right[0], text: 'Мяу' }, { id: right[1], text: 'Гав' }, { id: right[2], text: 'Му' }], correctPairs: left.map((leftId, index) => ({ leftId, rightId: right[index] })) } },
    { ...base, id: ids[6], type: 'ordering', title: 'Порядок', text: 'Расставьте по порядку', points: 2, definition: { type: 'ordering', items: [{ id: order[0], text: 'Первый' }, { id: order[1], text: 'Второй' }, { id: order[2], text: 'Третий' }], correctOrder: order } },
    { ...base, id: ids[7], type: 'fill_blank', title: 'Пропуск', text: 'Впишите слово', points: 1, definition: { type: 'fill_blank', blanks: [{ id: blank, acceptedAnswers: ['каска', 'шлем'] }], caseSensitive: false, whitespace: 'trim' } },
    { ...base, id: ids[8], type: 'short_answer', title: 'Короткий ответ', text: 'Сколько будет 2+2?', points: 1, definition: { type: 'short_answer', acceptedAnswers: ['4', 'четыре'], caseSensitive: false, whitespace: 'trim' } },
    { ...base, id: ids[9], type: 'short_answer', title: 'Ручная проверка', text: 'Опишите порядок эвакуации', points: 5, definition: { type: 'short_answer', acceptedAnswers: [], manualReview: true, caseSensitive: false, whitespace: 'trim' } },
  ];
  // Ожидаемые баллы сотрудника по каждому вопросу (ответы ниже подобраны под них).
  const expected = [1, 1, 0, 1, 1, 2, 0, 1, 1, 0];
  let reviewScore = 4;
  const answerFor = {};

  let imageIds = [];
  if (withImages) {
    const material = (fileId) => JSON.stringify({ kind: 'file', fileId, caption: '', alt: '' });
    const uploaded = [];
    for (let index = 0; index < 3; index += 1) {
      const form = new FormData();
      form.append('file', new Blob([PNG], { type: 'image/png' }), `smoke-${index}.png`);
      const upload = await admin('POST', '/assessment-images', form);
      check(`загрузка картинки ${index + 1}`, okStatus(upload) && typeof upload.json?.id === 'string', short(upload.json));
      if (!okStatus(upload)) return;
      uploaded.push(upload.json.id);
    }
    imageIds = uploaded;
    const link = await admin('GET', `/assessment-images/${uploaded[0]}`);
    check('API отдаёт ссылку на картинку', link.status === 200 && typeof link.json?.url === 'string', short(link.json));
    const shown = link.json?.url ? await fetch(link.json.url).catch((error) => ({ status: 0, error })) : { status: 0 };
    check('ссылка на картинку открывается (хранилище доступно по адресу из ссылки)', shown.status === 200, `HTTP ${shown.status}; ссылка ведёт на ${link.json?.url?.split('?')[0]}. Проверьте S3_FILE_ORIGIN`);
    const listed = await admin('GET', '/assessment-images');
    check('список загруженных картинок', listed.status === 200 && listed.json.ids?.includes(uploaded[0]), short(listed.json));
    const zone = uuid(), object = uuid(), categories = [uuid(), uuid()], cards = [uuid(), uuid()];
    questions.push(
      { ...base, id: uuid(), type: 'image_drop', title: 'Картинка с зонами', text: 'Перетащите объект в зону', points: 2, definition: { type: 'image_drop', background: material(uploaded[0]), objects: [{ id: object, text: 'Объект' }], zones: [{ id: zone, shape: 'rect', x: 10, y: 10, width: 40, height: 40 }], correctPairs: [{ zoneId: zone, objectId: object }] } },
      { ...base, id: uuid(), type: 'card_sort', title: 'Карточки по группам', text: 'Разложите карточки', points: 2, definition: { type: 'card_sort', categories: [{ id: categories[0], text: 'Группа 1' }, { id: categories[1], text: 'Группа 2' }], cards: [{ id: cards[0], text: 'Карточка', image: material(uploaded[1]) }, { id: cards[1], text: 'Карточка 2' }], correctPlacements: [{ cardId: cards[0], categoryId: categories[0] }, { cardId: cards[1], categoryId: categories[1] }] } },
    );
    const [dropQuestion, sortQuestion] = questions.slice(-2);
    answerFor[dropQuestion.id] = { questionId: dropQuestion.id, response: { type: 'image_drop', placements: [{ zoneId: zone, objectId: object }] } };
    answerFor[sortQuestion.id] = { questionId: sortQuestion.id, response: { type: 'card_sort', placements: [{ cardId: cards[0], categoryId: categories[0] }, { cardId: cards[1], categoryId: categories[1] }] } };
    expected.push(2, 2);
  }

  const settings = { title: 'Тестовый тест: все типы вопросов', description: '<p>Автоматическая проверка модуля «Тесты»</p>', status: 'draft', mode: 'graded', passingScore: 60, maxAttempts: 3, timeLimitMinutes: 30, availableAfterCourseCompletion: false, passMessage: '<p>Отлично</p>', failMessage: '<p>Повторите</p>', showCorrectAnswers: true, randomizeOrder: false, policy, presentation };
  const content = { settings, questions };
  const saved = await admin('PATCH', `/assessments/${id}/editor`, { revision: editor.json.assessment.updatedAt, action: 'save', confirmPublished: false, content });
  check(`сохранение вопросов (${questions.length})`, okStatus(saved), short(saved.json));
  const reopened = await admin('GET', `/assessments/${id}/editor`);
  check('все вопросы на месте после сохранения', reopened.json.questions?.length === questions.length, reopened.json.questions?.length);
  const published = await admin('PATCH', `/assessments/${id}/editor`, { revision: reopened.json.assessment.updatedAt, action: 'publish', confirmPublished: false, content: { ...content, settings: { ...settings, status: 'published' } } });
  check('публикация', okStatus(published), short(published.json));

  const assigned = await admin('POST', `/assessments/${id}/standalone/assignments`, { target: 'user', targetId: learnerId, dueAt: new Date(Date.now() + 7 * 864e5).toISOString() });
  check('назначение сотруднику', okStatus(assigned), short(assigned.json));
  const link = await admin('POST', `/assessments/${id}/standalone/link`);
  check('выпуск ссылки', okStatus(link), short(link.json));
  const mine = await learner('GET', '/assessments/standalone/mine');
  check('сотрудник видит назначенный тест', JSON.stringify(mine.json).includes(id), short(mine.json));

  const started = await learner('POST', `/assessments/${id}/attempts/start`);
  check('старт попытки', okStatus(started), short(started.json));
  const shown = started.json.questions ?? (await learner('GET', `/assessments/${id}/questions`)).json;
  check('сотрудник получает все вопросы', Array.isArray(shown) && shown.length === questions.length, shown?.length);
  const leaked = JSON.stringify(shown);
  check('в вопросах сотрудника нет ключей ответов', !leaked.includes('correctAnswer') && !leaked.includes('acceptedAnswers') && !leaked.includes('correctPairs') && !leaked.includes('correctOrder') && !leaked.includes('correctPlacements'), 'ключ ответа виден сотруднику');
  const optionId = (index, text) => shown.find((question) => question.id === ids[index])?.options?.find((item) => item.text === text)?.id;
  const answers = [
    { questionId: ids[0], selectedOptionId: optionId(0, 'Астана') },
    { questionId: ids[1], selectedOptionIds: [optionId(1, '2')] },
    { questionId: ids[2], selectedOptionIds: [optionId(2, '2'), optionId(2, '4')] },
    { questionId: ids[3], selectedOptionIds: [optionId(3, 'Яблоко'), optionId(3, 'Стол')] },
    { questionId: ids[4], response: { type: 'true_false', value: true } },
    { questionId: ids[5], response: { type: 'matching', pairs: left.map((leftId, index) => ({ leftId, rightId: right[index] })) } },
    { questionId: ids[6], response: { type: 'ordering', itemIds: [order[1], order[0], order[2]] } },
    { questionId: ids[7], response: { type: 'fill_blank', blanks: [{ blankId: blank, value: ' КАСКА ' }] } },
    { questionId: ids[8], response: { type: 'short_answer', text: 'Четыре' } },
    { questionId: ids[9], response: { type: 'short_answer', text: 'Выйти через запасной выход' } },
    ...Object.values(answerFor),
  ];
  const autosaved = await learner('POST', `/assessments/${id}/attempts/answer`, { attemptId: started.json.id, answer: answers[0] });
  check('автосохранение ответа', okStatus(autosaved), short(autosaved.json));
  const submitted = await learner('POST', `/assessments/${id}/attempts`, { attemptId: started.json.id, answers });
  check('отправка ответов', okStatus(submitted), short(submitted.json));
  check('до ручной проверки попытка ждёт проверки', submitted.json.status === 'pending_review', submitted.json.status);
  const attemptId = submitted.json.id ?? started.json.id;

  const result = await learner('GET', `/attempts/${attemptId}/result`);
  const byTitle = new Map((result.json.answers ?? []).map((answer) => [answer.question?.title, answer.score]));
  const titles = questions.map((question) => question.title);
  expected.forEach((score, index) => check(`баллы: «${titles[index]}» = ${score}`, byTitle.get(titles[index]) === score, `получено ${byTitle.get(titles[index])}`));

  const queue = await admin('GET', '/assessment-reviews');
  const pending = (queue.json.answers ?? []).find((answer) => answer.assessmentId === id);
  check('ручной ответ попал в очередь проверки', Boolean(pending), short(queue.json));
  if (pending) {
    const reviewed = await admin('POST', `/assessment-reviews/${pending.id}`, { score: reviewScore, comment: 'Проверено автоматически' });
    check('оценка ручного ответа', okStatus(reviewed), short(reviewed.json));
  }
  const total = expected.reduce((sum, score) => sum + score, 0) + reviewScore;
  const max = questions.reduce((sum, question) => sum + question.points, 0);
  const final = await learner('GET', `/attempts/${attemptId}/result`);
  check(`итог ${total} из ${max}`, final.json.score === total && final.json.maxScore === max, `получено ${final.json.score} из ${final.json.maxScore}`);
  check('попытка завершена и сдана', final.json.status === 'completed' && final.json.passed === true, `${final.json.status}, сдан: ${final.json.passed}`);

  for (const [name, path] of [['отчёт теста', `/assessments/${id}/report`], ['результаты', `/assessments/${id}/results`], ['аналитика', `/assessments/${id}/analytics`], ['отчёт попытки', `/attempts/${attemptId}/report`], ['где используется', `/assessments/${id}/placements`], ['библиотека тестов', '/assessments/library?pageSize=5']]) {
    const response = await admin('GET', path);
    check(name, response.status === 200, `HTTP ${response.status} ${short(response.json)}`);
  }
  const pdf = await admin('GET', `/attempts/${attemptId}/report/pdf?locale=ru`);
  check('PDF отчёта попытки', pdf.status === 200 && (pdf.headers.get('content-type') ?? '').includes('pdf'), `HTTP ${pdf.status}`);
  const copy = await admin('POST', `/assessments/${id}/copy`, {});
  check('копирование теста', okStatus(copy), short(copy.json));
  const folder = await admin('POST', '/assessment-folders', { name: 'Тестовая папка (автопроверка)' });
  check('создание папки', okStatus(folder), short(folder.json));
  if (okStatus(folder)) {
    const moved = await admin('POST', '/assessment-folders/bulk', { action: 'move', kind: 'assessment', ids: [id], parentId: folder.json.id });
    check('перенос теста в папку', okStatus(moved), short(moved.json));
  }
  const feedback = await admin('GET', `/assessments/${id}/feedback`);
  check('форма обратной связи теста', feedback.status === 200, short(feedback.json));
  const survey = await admin('POST', '/assessments', { organizationId: ORG, title: 'Тестовый опрос (автопроверка)', slug: `${slug}-survey`, mode: 'survey' });
  check('создание опроса', okStatus(survey), short(survey.json));

  if (cleanup) {
    for (const target of [id, copy.json?.id, survey.json?.id].filter(Boolean)) await admin('DELETE', `/assessments/${target}`);
    if (folder.json?.id) await admin('POST', '/assessment-folders/bulk', { action: 'delete', kind: 'folder', ids: [folder.json.id] });
    console.log('Созданное удалено (--delete).');
  }
  void imageIds;
}

try {
  await main();
} catch (error) {
  check('прогон дошёл до конца', false, error instanceof Error ? error.message : error);
}
for (const [status, name, detail] of rows) console.log(`${status} | ${name}${detail ? ` | ${detail}` : ''}`);
console.log(`\n${rows.length - failed} из ${rows.length} проверок прошли${withImages ? ' (с картинками)' : ' (без картинок: флаг --images)'}.`);
process.exit(failed ? 1 : 0);
