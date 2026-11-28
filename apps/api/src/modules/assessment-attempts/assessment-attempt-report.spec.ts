import { buildReportQuestions, type ReportAnswerInput } from './assessment-attempt-report.js';
import { renderAttemptReportPdf } from './assessment-attempt-report-pdf.js';
import type { AttemptReport } from './assessment-attempt-report.service.js';

const guid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const option = (n: number, text: string, isCorrect: boolean, order = n) => ({ id: guid(n), text, isCorrect, order });

function answer(question: ReportAnswerInput['question'], rest: Partial<ReportAnswerInput> = {}): ReportAnswerInput {
  return { questionId: question.id, selectedOptionId: null, selectedOptionIds: null, response: null, frozenQuestion: null, reviewPending: false, reviewComment: null, isCorrect: false, score: 0, question, ...rest };
}

const choice = { id: guid(1), type: 'multiple_choice', title: 'Pick all safe', text: null, points: 3, order: 0, definition: null,
  options: [option(11, 'Helmet', true), option(12, 'Phone', false), option(13, 'Gloves', true)] };

describe('attempt report questions (PR 571)', () => {
  it('marks the right options and the ones the employee chose', () => {
    const [question] = buildReportQuestions([answer(choice, { selectedOptionIds: [guid(11), guid(12)], score: 1 })]);
    expect(question).toMatchObject({ number: 1, status: 'partial', score: 1, points: 3 });
    expect(question!.options).toEqual([
      { id: guid(11), text: 'Helmet', correct: true, selected: true },
      { id: guid(12), text: 'Phone', correct: false, selected: true },
      { id: guid(13), text: 'Gloves', correct: true, selected: false },
    ]);
  });

  it('shows the question as it was in the attempt, not as it is now', () => {
    const frozen = { question: { ...choice, text: null, imageUrl: null, scoringMode: 'all_or_nothing', title: 'Old wording',
      options: [{ ...option(11, 'Hard hat', true), imageUrl: null }, { ...option(12, 'Phone', false), imageUrl: null }],
      assessment: { id: guid(99), title: 'T', passingScore: 70, maxAttempts: null } }, revealAnswers: false };
    const [question] = buildReportQuestions([answer({ ...choice, title: 'New wording' }, { frozenQuestion: frozen, selectedOptionIds: [guid(11)], isCorrect: true, score: 3 })]);
    expect(question).toMatchObject({ title: 'Old wording', status: 'correct' });
    expect(question!.options.map(({ text }) => text)).toEqual(['Hard hat', 'Phone']);
  });

  it('puts the given and the right answer side by side for matching, ordering, blanks, text and true or false', () => {
    const base = { text: null, points: 2, options: [] };
    const matching = { ...base, id: guid(2), type: 'matching', title: 'Match', order: 1, definition: { type: 'matching', left: [{ id: 'l1', text: 'Red' }, { id: 'l2', text: 'Blue' }],
      right: [{ id: 'r1', text: 'Stop' }, { id: 'r2', text: 'Go' }], correctPairs: [{ leftId: 'l1', rightId: 'r1' }, { leftId: 'l2', rightId: 'r2' }] } };
    const ordering = { ...base, id: guid(3), type: 'ordering', title: 'Order', order: 2, definition: { type: 'ordering', items: [{ id: 'a', text: 'First' }, { id: 'b', text: 'Second' }], correctOrder: ['a', 'b'] } };
    const blanks = { ...base, id: guid(4), type: 'fill_blank', title: 'Blanks', order: 3, definition: { type: 'fill_blank', caseSensitive: false, whitespace: 'trim', blanks: [{ id: 'x', acceptedAnswers: ['Fire', 'Flame'] }] } };
    const short = { ...base, id: guid(5), type: 'short_answer', title: 'Short', order: 4, definition: { type: 'short_answer', manualReview: false, caseSensitive: false, whitespace: 'trim', acceptedAnswers: ['yes'] } };
    const flag = { ...base, id: guid(6), type: 'true_false', title: 'Flag', order: 5, definition: { type: 'true_false', correctAnswer: true } };
    const questions = buildReportQuestions([
      answer(matching, { response: { type: 'matching', pairs: [{ leftId: 'l1', rightId: 'r2' }, { leftId: 'l2', rightId: 'r2' }] }, score: 1 }),
      answer(ordering, { response: { type: 'ordering', itemIds: ['b', 'a'] } }),
      answer(blanks, { response: { type: 'fill_blank', blanks: [{ blankId: 'x', value: ' FLAME ' }] }, isCorrect: true, score: 2 }),
      answer(short, { response: { type: 'short_answer', text: 'no' } }),
      answer(flag, { response: { type: 'true_false', value: false } }),
    ]);
    expect(questions[0]!.rows).toEqual([
      { index: 1, label: 'Red', given: 'Go', expected: 'Stop', right: false },
      { index: 2, label: 'Blue', given: 'Go', expected: 'Go', right: true },
    ]);
    expect(questions[1]!.rows.map(({ given, expected, right }) => [given, expected, right])).toEqual([['Second', 'First', false], ['First', 'Second', false]]);
    expect(questions[2]!.rows).toEqual([{ index: 1, label: null, given: ' FLAME ', expected: 'Fire / Flame', right: true }]);
    expect(questions[3]!.rows[0]).toMatchObject({ given: 'no', expected: 'yes', right: false });
    expect(questions[4]!.rows[0]).toMatchObject({ given: false, expected: true, right: false });
  });

  it('keeps an answer that waits for a reviewer pending and shows the comment', () => {
    const manual = { id: guid(7), type: 'short_answer', title: 'Explain', text: null, points: 5, order: 0, options: [],
      definition: { type: 'short_answer', manualReview: true, caseSensitive: false, whitespace: 'trim', acceptedAnswers: [] } };
    const [question] = buildReportQuestions([answer(manual, { response: { type: 'short_answer', text: 'because' }, reviewPending: true, reviewComment: 'Check later' })]);
    expect(question).toMatchObject({ status: 'pending', comment: 'Check later' });
    expect(question!.rows[0]).toMatchObject({ expected: null, right: null });
  });

  it('orders the questions by their position', () => {
    const first = { ...choice, id: guid(20), order: 5, title: 'Later' };
    const second = { ...choice, id: guid(21), order: 1, title: 'Sooner' };
    expect(buildReportQuestions([answer(first), answer(second)]).map(({ title, number }) => [title, number])).toEqual([['Sooner', 1], ['Later', 2]]);
  });
});

describe('attempt report PDF (PR 571)', () => {
  const report = (count: number): AttemptReport => ({
    attempt: { id: guid(1), status: 'completed', passed: true, score: count, maxScore: count, percentage: 100, startedAt: new Date('2026-11-28T10:00:00Z'),
      completedAt: new Date('2026-11-28T10:20:00Z'), durationSeconds: 1200, correct: count, total: count, passingScore: 80, number: 1, of: 2 },
    assessment: { id: guid(2), title: 'Fire safety' }, employee: { id: guid(3), name: 'Иванов Иван', email: 'a@example.test', department: 'Цех 1' },
    organization: { name: 'ООО «Пример»' }, scoring: 'partial', changedSince: true,
    questions: buildReportQuestions(Array.from({ length: count }, (_, index) => answer({
      ...choice, id: guid(100 + index), order: index, title: `Вопрос ${index + 1} ${'очень длинный текст '.repeat(8)}`,
      options: [option(1000 + index * 3, 'Вариант '.repeat(30), true), option(1001 + index * 3, '中文选项', false), option(1002 + index * 3, 'C', false)],
    }, { selectedOptionIds: [guid(1000 + index * 3)], isCorrect: true, score: 3 }))),
  });

  it.each(['ru', 'en', 'kk', 'zh'] as const)('renders a 65-question report in %s on several pages', async (locale) => {
    const started = Date.now();
    const file = await renderAttemptReportPdf(report(65), locale);
    expect(file.subarray(0, 5).toString()).toBe('%PDF-');
    expect((file.toString('latin1').match(/\/Type \/Page\b/g) ?? []).length).toBeGreaterThan(5);
    // A synchronous answer is fine only while a big test stays far below a request timeout.
    expect(Date.now() - started).toBeLessThan(5000);
  });

  it('renders a report without questions', async () => {
    const file = await renderAttemptReportPdf(report(0), 'en');
    expect(file.subarray(0, 5).toString()).toBe('%PDF-');
  });
});
