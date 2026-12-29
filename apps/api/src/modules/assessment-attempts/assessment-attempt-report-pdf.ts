import PDFDocument from 'pdfkit';

import { PdfFontBook } from '../checklists/public.js';
import type { AttemptReport } from './assessment-attempt-report.service.js';
import type { ReportQuestion, ReportValue } from './assessment-attempt-report.js';

export type AttemptReportLocale = 'ru' | 'en' | 'kk' | 'zh';

type Labels = {
  title: string; employee: string; department: string; test: string; attempt: (number: number, of: number) => string; date: string; status: string;
  passed: string; failed: string; review: string; correct: (correct: number, total: number) => string; percent: string; passing: string; score: string; time: string; leaves: string;
  scoring: string; allOrNothing: string; partial: string; changed: string; yes: string; no: string; none: string;
  types: Record<string, string>; questionStatus: Record<'correct' | 'partial' | 'incorrect' | 'pending', string>;
  points: (score: number, max: number) => string; option: string; right: string; chosen: string; given: string; expected: string; comment: string;
  page: (page: number, pages: number) => string; minutes: (minutes: number, seconds: number) => string; noAnswer: string;
};

const LABELS: Record<AttemptReportLocale, Labels> = {
  ru: {
    title: 'Результаты прохождения теста', employee: 'Сотрудник', department: 'Подразделение', test: 'Тест', attempt: (n, of) => `${n} из ${of}`, date: 'Дата (UTC)', status: 'Статус',
    passed: 'Сдан', failed: 'Не сдан', review: 'Ожидает проверки', correct: (c, t) => `Верных ответов: ${c} из ${t}`, percent: 'Результат', passing: 'Проходной балл', score: 'Баллы', time: 'Время', leaves: 'Уходы со страницы',
    scoring: 'Вопросы с несколькими ответами', allOrNothing: 'всё или ничего', partial: 'частичный балл', changed: 'После этой попытки тест изменили: показаны вопросы так, как их видел сотрудник.',
    yes: 'Верно', no: 'Неверно', none: '—',
    types: { single_choice: 'Один ответ', multiple_choice: 'Несколько ответов', true_false: 'Верно или неверно', matching: 'Соответствие', ordering: 'Порядок', fill_blank: 'Пропуски', short_answer: 'Короткий ответ', image_drop: 'Объекты на изображении', card_sort: 'Сортировка карточек', hotspot: 'Место на картинке', numeric: 'Число' },
    questionStatus: { correct: 'Верно', partial: 'Частично', incorrect: 'Неверно', pending: 'Ждёт проверки' },
    points: (s, m) => `${s} из ${m} б.`, option: 'Вариант', right: 'Верный', chosen: 'Ответ сотрудника', given: 'Ответ сотрудника', expected: 'Верный ответ', comment: 'Комментарий проверяющего',
    page: (p, n) => `Страница ${p} из ${n}`, minutes: (m, s) => `${m} мин ${s} с`, noAnswer: 'нет ответа',
  },
  en: {
    title: 'Test attempt report', employee: 'Employee', department: 'Department', test: 'Test', attempt: (n, of) => `${n} of ${of}`, date: 'Date (UTC)', status: 'Status',
    passed: 'Passed', failed: 'Failed', review: 'Awaiting review', correct: (c, t) => `Correct answers: ${c} of ${t}`, percent: 'Result', passing: 'Passing score', score: 'Points', time: 'Time', leaves: 'Left the page',
    scoring: 'Multiple-answer questions', allOrNothing: 'all or nothing', partial: 'partial score', changed: 'The test was edited after this attempt: the questions are shown as the employee saw them.',
    yes: 'True', no: 'False', none: '—',
    types: { single_choice: 'Single answer', multiple_choice: 'Multiple answers', true_false: 'True or false', matching: 'Matching', ordering: 'Ordering', fill_blank: 'Fill in the blanks', short_answer: 'Short answer', image_drop: 'Objects on an image', card_sort: 'Card sorting', hotspot: 'Spot on a picture', numeric: 'Number' },
    questionStatus: { correct: 'Correct', partial: 'Partly correct', incorrect: 'Incorrect', pending: 'Awaiting review' },
    points: (s, m) => `${s} of ${m} pts`, option: 'Option', right: 'Correct', chosen: 'Employee answer', given: 'Employee answer', expected: 'Correct answer', comment: 'Reviewer comment',
    page: (p, n) => `Page ${p} of ${n}`, minutes: (m, s) => `${m} min ${s} s`, noAnswer: 'no answer',
  },
  kk: {
    title: 'Тест тапсыру нәтижелері', employee: 'Қызметкер', department: 'Бөлім', test: 'Тест', attempt: (n, of) => `${n} / ${of}`, date: 'Күні (UTC)', status: 'Күйі',
    passed: 'Тапсырды', failed: 'Тапсырмады', review: 'Тексеруді күтуде', correct: (c, t) => `Дұрыс жауаптар: ${c} / ${t}`, percent: 'Нәтиже', passing: 'Өту балы', score: 'Ұпай', time: 'Уақыты', leaves: 'Беттен шығу',
    scoring: 'Бірнеше жауабы бар сұрақтар', allOrNothing: 'не бәрі, не ештеңе', partial: 'ішінара ұпай', changed: 'Бұл әрекеттен кейін тест өзгертілді: сұрақтар қызметкер көрген күйінде көрсетілген.',
    yes: 'Дұрыс', no: 'Бұрыс', none: '—',
    types: { single_choice: 'Бір жауап', multiple_choice: 'Бірнеше жауап', true_false: 'Дұрыс немесе бұрыс', matching: 'Сәйкестік', ordering: 'Реттілік', fill_blank: 'Бос орындар', short_answer: 'Қысқа жауап', image_drop: 'Суреттегі нысандар', card_sort: 'Карточкаларды сұрыптау', hotspot: 'Суреттегі орын', numeric: 'Сан' },
    questionStatus: { correct: 'Дұрыс', partial: 'Ішінара', incorrect: 'Бұрыс', pending: 'Тексеруді күтуде' },
    points: (s, m) => `${s} / ${m} ұпай`, option: 'Нұсқа', right: 'Дұрыс', chosen: 'Қызметкер жауабы', given: 'Қызметкер жауабы', expected: 'Дұрыс жауап', comment: 'Тексерушінің пікірі',
    page: (p, n) => `${p} / ${n} бет`, minutes: (m, s) => `${m} мин ${s} с`, noAnswer: 'жауап жоқ',
  },
  zh: {
    title: '测试作答报告', employee: '员工', department: '部门', test: '测试', attempt: (n, of) => `第 ${n} 次，共 ${of} 次`, date: '日期 (UTC)', status: '状态',
    passed: '已通过', failed: '未通过', review: '待审核', correct: (c, t) => `答对：${c} / ${t}`, percent: '成绩', passing: '及格分', score: '得分', time: '用时', leaves: '离开页面',
    scoring: '多选题', allOrNothing: '全对才得分', partial: '部分得分', changed: '此次作答之后测试已被修改：题目按员工当时看到的内容显示。',
    yes: '正确', no: '错误', none: '—',
    types: { single_choice: '单选', multiple_choice: '多选', true_false: '判断', matching: '匹配', ordering: '排序', fill_blank: '填空', short_answer: '简答', image_drop: '图片拖放', card_sort: '卡片分类', hotspot: '图片上的位置', numeric: '数字' },
    questionStatus: { correct: '正确', partial: '部分正确', incorrect: '错误', pending: '待审核' },
    points: (s, m) => `${s} / ${m} 分`, option: '选项', right: '正确', chosen: '员工答案', given: '员工答案', expected: '正确答案', comment: '审核意见',
    page: (p, n) => `第 ${p} 页，共 ${n} 页`, minutes: (m, s) => `${m} 分 ${s} 秒`, noAnswer: '未作答',
  },
};

const MARGIN = 40;
const WIDTH = 595.28 - MARGIN * 2;
const BOTTOM = 841.89 - 52;
const INK = '#172234';
const MUTED = '#5b6678';
const GOOD = '#157a3c';
const BAD = '#b42318';
const WARN = '#a15c07';
const LINE = '#cbd5e1';

/** Stage 28.11: returns to the page during the test, only for a test that records them. */
function leaveFacts(leaves: AttemptReport['attempt']['leaves'], labels: Labels): [string, string][] {
  return leaves ? [[labels.leaves, `${leaves.count} · ${labels.minutes(Math.floor(leaves.seconds / 60), leaves.seconds % 60)}`]] : [];
}

export function renderAttemptReportPdf(report: AttemptReport, locale: AttemptReportLocale): Promise<Buffer> {
  const labels = LABELS[locale];
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: MARGIN, bufferPages: true, info: { Title: `${labels.title}: ${report.assessment.title}`, Author: 'LMS', Subject: labels.title } });
    const chunks: Buffer[] = [];
    doc.on('data', (chunk: Buffer) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    try {
      draw(doc, report, labels, locale);
      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

function draw(doc: InstanceType<typeof PDFDocument>, report: AttemptReport, labels: Labels, locale: AttemptReportLocale) {
  const fonts = new PdfFontBook(doc);
  let y = MARGIN;
  const text = (value: string, options: { size: number; x?: number; width?: number; weight?: 400 | 700; color?: string; align?: 'left' | 'right' }) => {
    const width = options.width ?? WIDTH;
    const box = { size: options.size, width, weight: options.weight ?? 400 };
    fonts.write(value, { ...box, color: options.color ?? INK, x: options.x ?? MARGIN, y, ...(options.align ? { align: options.align } : {}) });
    return fonts.height(value, box);
  };
  const need = (height: number) => { if (y + height > BOTTOM) { doc.addPage(); y = MARGIN; } };
  const rule = () => { doc.moveTo(MARGIN, y).lineTo(MARGIN + WIDTH, y).strokeColor(LINE).lineWidth(0.5).stroke(); };
  const show = (value: ReportValue) => value === null || value === '' ? labels.none : typeof value === 'boolean' ? (value ? labels.yes : labels.no) : value;

  const { attempt } = report;
  const date = (value: Date | null) => value ? new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale, { dateStyle: 'short', timeStyle: 'short', timeZone: 'UTC' }).format(value) : labels.none;
  const duration = attempt.durationSeconds === null ? labels.none : labels.minutes(Math.floor(attempt.durationSeconds / 60), attempt.durationSeconds % 60);
  const status = attempt.status === 'pending_review' ? labels.review : attempt.passed ? labels.passed : labels.failed;

  y += text(labels.title, { size: 18, weight: 700 }) + 4;
  y += text(report.assessment.title, { size: 12, weight: 700, color: MUTED }) + 10;

  const facts: [string, string][] = [
    [labels.employee, report.employee.name || report.employee.email], [labels.department, report.employee.department ?? labels.none],
    [labels.test, report.assessment.title], [labels.date, date(attempt.completedAt ?? attempt.startedAt)],
    ['№', labels.attempt(attempt.number, attempt.of)], [labels.status, status],
    [labels.percent, `${attempt.percentage}%`], [labels.passing, `${attempt.passingScore}%`],
    [labels.score, `${attempt.score} / ${attempt.maxScore}`], [labels.time, duration], ...leaveFacts(attempt.leaves, labels),
  ];
  const columnWidth = WIDTH / 2 - 8;
  for (let index = 0; index < facts.length; index += 2) {
    const pair = facts.slice(index, index + 2);
    const height = Math.max(...pair.map(([name, value]) => fonts.height(`${name}: ${value}`, { size: 10, width: columnWidth })));
    need(height + 4);
    pair.forEach(([name, value], column) => {
      const x = MARGIN + column * (columnWidth + 16);
      fonts.write(`${name}: `, { size: 10, width: columnWidth, weight: 400, color: MUTED, x, y });
      const prefix = fonts.inlineWidth(`${name}: `, 400, 10);
      fonts.write(value, { size: 10, width: Math.max(40, columnWidth - prefix), weight: 700, color: INK, x: x + prefix, y });
    });
    y += height + 4;
  }
  y += text(`${labels.scoring}: ${report.scoring === 'partial' ? labels.partial : labels.allOrNothing}`, { size: 9, color: MUTED }) + 4;
  y += text(labels.correct(attempt.correct, attempt.total), { size: 11, weight: 700 }) + 4;
  if (report.changedSince) y += text(labels.changed, { size: 9, color: WARN }) + 4;
  y += 4;
  rule();
  y += 10;

  for (const question of report.questions) drawQuestion(question);

  function colorOf(status: ReportQuestion['status']) { return status === 'correct' ? GOOD : status === 'incorrect' ? BAD : WARN; }

  function drawQuestion(question: ReportQuestion) {
    const heading = `${question.number}. ${question.title}`;
    const headingBox = { size: 11, width: WIDTH - 120, weight: 700 as const };
    const firstRow = 22;
    need(fonts.height(heading, headingBox) + 18 + firstRow);
    fonts.write(heading, { ...headingBox, color: INK, x: MARGIN, y });
    fonts.write(`${labels.questionStatus[question.status]} · ${labels.points(question.score, question.points)}`, {
      size: 9, width: 112, weight: 700, color: colorOf(question.status), x: MARGIN + WIDTH - 112, y, align: 'right',
    });
    y += Math.max(fonts.height(heading, headingBox), fonts.height(`${labels.questionStatus[question.status]} · ${labels.points(question.score, question.points)}`, { size: 9, width: 112, weight: 700 })) + 2;
    y += text(labels.types[question.type] ?? question.type, { size: 8, color: MUTED }) + 4;
    if (question.text) {
      const lines = fonts.wrap(question.text, 400, 9, WIDTH);
      for (const line of lines) { need(12); y += text(line, { size: 9 }); }
      y += 2;
    }

    if (question.options.length) {
      const optionWidth = WIDTH - 150;
      for (const option of question.options) {
        const label = option.text || labels.none;
        const height = fonts.height(label, { size: 9, width: optionWidth - 6 });
        need(height + 6);
        const wrong = option.selected && !option.correct;
        fonts.write(label, { size: 9, width: optionWidth - 6, weight: option.selected ? 700 : 400, color: wrong ? BAD : INK, x: MARGIN + 6, y });
        if (option.correct) fonts.write(labels.right, { size: 8, width: 70, weight: 700, color: GOOD, x: MARGIN + optionWidth, y });
        if (option.selected) fonts.write(labels.chosen, { size: 8, width: 80, weight: 700, color: option.correct ? GOOD : BAD, x: MARGIN + optionWidth + 70, y });
        y += height + 4;
      }
    }

    if (question.rows.length) {
      const labelled = question.rows.some((row) => row.label);
      const labelWidth = labelled ? 130 : 0;
      const markWidth = 14;
      const rest = (WIDTH - labelWidth - markWidth) / 2;
      need(14);
      fonts.write(labels.given, { size: 8, width: rest - 6, weight: 700, color: MUTED, x: MARGIN + labelWidth, y });
      fonts.write(labels.expected, { size: 8, width: rest - 6, weight: 700, color: MUTED, x: MARGIN + labelWidth + rest, y });
      y += 12;
      for (const row of question.rows) {
        const given = row.given === null || row.given === '' ? labels.noAnswer : show(row.given);
        const expected = show(row.expected);
        const height = Math.max(fonts.height(given, { size: 9, width: rest - 6 }), fonts.height(expected, { size: 9, width: rest - 6 }), labelled ? fonts.height(row.label ?? labels.none, { size: 9, width: labelWidth - 6 }) : 0);
        need(height + 6);
        if (labelled) fonts.write(row.label ?? labels.none, { size: 9, width: labelWidth - 6, color: INK, x: MARGIN, y });
        fonts.write(given, { size: 9, width: rest - 6, color: row.right === false ? BAD : row.right ? GOOD : INK, weight: 700, x: MARGIN + labelWidth, y });
        fonts.write(expected, { size: 9, width: rest - 6, color: INK, x: MARGIN + labelWidth + rest, y });
        y += height + 4;
      }
    }
    if (question.comment) {
      const note = `${labels.comment}: ${question.comment}`;
      need(fonts.height(note, { size: 9, width: WIDTH }) + 4);
      y += text(note, { size: 9, color: MUTED }) + 4;
    }
    y += 4;
    need(4);
    rule();
    y += 8;
  }

  const range = doc.bufferedPageRange();
  for (let index = 0; index < range.count; index += 1) {
    doc.switchToPage(range.start + index);
    // Without this pdfkit would add a page for text below the bottom margin.
    doc.page.margins.bottom = 0;
    const footerY = 841.89 - 34;
    const stamp = `${report.organization.name} · ${new Intl.DateTimeFormat(locale === 'zh' ? 'zh-CN' : locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date())}`;
    fonts.write(stamp, { size: 8, width: WIDTH - 130, color: MUTED, x: MARGIN, y: footerY });
    fonts.write(labels.page(index + 1, range.count), { size: 8, width: 120, color: MUTED, x: MARGIN + WIDTH - 120, y: footerY, align: 'right' });
  }
}
