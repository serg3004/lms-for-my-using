import { randomUUID } from 'node:crypto';
import type { FeedbackQuestion } from '@lms/shared/feedback-form';

import { buildFeedbackReport, ratingOf, type FeedbackResponseInput } from './assessment-feedback-report.js';

const [stars, scale, yes, pick, text, gone] = Array.from({ length: 6 }, () => randomUUID());
const [short, long] = [randomUUID(), randomUUID()];
const questions: FeedbackQuestion[] = [
  { id: stars!, type: 'stars', text: 'Rate', required: false },
  { id: scale!, type: 'scale', text: 'Difficulty', max: 10, required: false },
  { id: yes!, type: 'yes_no', text: 'Clear?', required: false },
  { id: pick!, type: 'choice', text: 'Length', multiple: false, required: false, options: [{ id: short!, text: 'Short' }, { id: long!, text: 'Long' }] },
  { id: text!, type: 'text', text: 'Improve', required: false },
];
const response = (name: string, department: string | null, day: string, answers: FeedbackResponseInput['answers'], seen = questions): FeedbackResponseInput =>
  ({ attemptId: randomUUID(), userId: randomUUID(), name, department, createdAt: new Date(`${day}T10:00:00Z`), answers, questions: seen });

describe('feedback report', () => {
  const responses = [
    response('Ann', 'Sales', '2026-11-20', { [stars!]: 5, [scale!]: 10, [yes!]: true, [pick!]: short!, [text!]: 'More examples' }),
    response('Boris', 'Sales', '2026-11-20', { [stars!]: 3, [yes!]: false, [pick!]: long! }),
    response('Clara', null, '2026-11-21', { [text!]: 'Fine' }),
  ];
  const report = buildFeedbackReport(questions, responses);

  it('counts the answers and the mean of each question', () => {
    expect(report.respondents).toBe(3);
    const byId = Object.fromEntries(report.questions.map((question) => [question.id, question]));
    expect(byId[stars!]).toMatchObject({ answered: 2, average: 4, max: 5 });
    expect(byId[stars!]!.options.map((option) => option.count)).toEqual([0, 0, 1, 0, 1]);
    expect(byId[scale!]).toMatchObject({ answered: 1, average: 10, max: 10 });
    expect(byId[yes!]!.options).toEqual([{ key: 'yes', label: null, count: 1, percent: 50 }, { key: 'no', label: null, count: 1, percent: 50 }]);
    expect(byId[pick!]!.options.map(({ label, count }) => [label, count])).toEqual([['Short', 1], ['Long', 1]]);
    expect(byId[text!]!.texts.map(({ name, text: value }) => [name, value])).toEqual([['Ann', 'More examples'], ['Clara', 'Fine']]);
  });

  it('puts every rating on a five-point scale and averages them over the people who rated', () => {
    expect(ratingOf(questions, { [stars!]: 4, [scale!]: 10 })).toBe(4.5);
    expect(ratingOf(questions, { [text!]: 'x' })).toBeNull();
    expect(report.average).toBe(4);
  });

  it('summarises by date and by department without a name', () => {
    expect(report.byDate).toEqual([{ date: '2026-11-20', count: 2, average: 4 }, { date: '2026-11-21', count: 1, average: null }]);
    expect(report.byDepartment).toEqual([{ department: 'Sales', count: 2, average: 4 }, { department: null, count: 1, average: null }]);
    expect(JSON.stringify(report.byDepartment)).not.toMatch(/Ann|Boris|Clara/);
  });

  it('names who answered and keeps their answers', () => {
    expect(report.rows.map(({ name, department }) => [name, department])).toEqual([['Ann', 'Sales'], ['Boris', 'Sales'], ['Clara', null]]);
  });

  it('keeps an answer to a question the author removed afterwards', () => {
    const old: FeedbackQuestion = { id: gone!, type: 'yes_no', text: 'Removed', required: false };
    const later = buildFeedbackReport(questions, [...responses, response('Dina', null, '2026-11-22', { [gone!]: true }, [old])]);
    expect(later.questions.map(({ id }) => id)).toEqual([...questions.map(({ id }) => id), gone]);
    expect(later.questions.at(-1)).toMatchObject({ text: 'Removed', answered: 1 });
  });

  it('is empty without answers', () => {
    expect(buildFeedbackReport(questions, [])).toMatchObject({ respondents: 0, average: null, byDate: [], byDepartment: [], rows: [] });
  });
});
