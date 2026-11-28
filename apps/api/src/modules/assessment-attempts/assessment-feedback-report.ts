import type { FeedbackAnswers, FeedbackQuestion } from '@lms/shared/feedback-form';

export type FeedbackResponseInput = {
  attemptId: string; userId: string; name: string; department: string | null; createdAt: Date;
  answers: FeedbackAnswers; questions: FeedbackQuestion[];
};

export type FeedbackQuestionReport = {
  id: string; type: FeedbackQuestion['type']; text: string; answered: number;
  /** Mean of a stars or scale question; null for the other kinds. */
  average: number | null; max: number | null;
  /** Stars and scale: one entry per value; yes or no: `yes`, `no`; choice: one entry per option, labelled. */
  options: { key: string; label: string | null; count: number; percent: number }[];
  texts: { attemptId: string; name: string; text: string }[];
};

export type FeedbackReport = {
  respondents: number;
  /** Mean over the people who gave a rating, each one's ratings counted on a five-point scale. */
  average: number | null;
  questions: FeedbackQuestionReport[];
  byDate: { date: string; count: number; average: number | null }[];
  /** Only counts and means: no name is attached to a department row. */
  byDepartment: { department: string | null; count: number; average: number | null }[];
  rows: { attemptId: string; userId: string; name: string; department: string | null; createdAt: Date; answers: FeedbackAnswers }[];
};

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) => values.length ? round(values.reduce((sum, value) => sum + value, 0) / values.length) : null;

/** One person's rating on a five-point scale, from the questions of the form they saw. */
export function ratingOf(questions: FeedbackQuestion[], answers: FeedbackAnswers): number | null {
  const values = questions.flatMap((question) => {
    const value = answers[question.id];
    if (typeof value !== 'number') return [];
    if (question.type === 'stars') return [value];
    if (question.type === 'scale') return [value * 5 / question.max];
    return [];
  });
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

/**
 * Aggregates the answers of one test's feedback form. The questions are the ones of the current form first, then the ones
 * an earlier form had and the author removed since, so an answer given once is never hidden by a later edit.
 */
export function buildFeedbackReport(current: FeedbackQuestion[], responses: FeedbackResponseInput[]): FeedbackReport {
  const questions = new Map<string, FeedbackQuestion>(current.map((question) => [question.id, question]));
  const optionText = new Map<string, string>();
  for (const response of responses) {
    for (const question of response.questions) {
      if (!questions.has(question.id)) questions.set(question.id, question);
    }
  }
  for (const question of questions.values()) if (question.type === 'choice') for (const option of question.options) optionText.set(option.id, option.text);
  for (const response of responses) for (const question of response.questions) {
    if (question.type === 'choice') for (const option of question.options) if (!optionText.has(option.id)) optionText.set(option.id, option.text);
  }

  const ratings = responses.map((response) => ratingOf(response.questions, response.answers));
  const groups = <Key extends string | null>(keyOf: (response: FeedbackResponseInput) => Key) => {
    const map = new Map<Key, number[]>();
    const counts = new Map<Key, number>();
    responses.forEach((response, index) => {
      const key = keyOf(response);
      counts.set(key, (counts.get(key) ?? 0) + 1);
      const rating = ratings[index];
      if (rating !== null && rating !== undefined) map.set(key, [...(map.get(key) ?? []), rating]);
    });
    return [...counts].map(([key, count]) => ({ key, count, average: mean(map.get(key) ?? []) }));
  };

  return {
    respondents: responses.length,
    average: mean(ratings.filter((rating): rating is number => rating !== null)),
    questions: [...questions.values()].map((question) => {
      const given = responses.flatMap((response) => response.answers[question.id] === undefined ? [] : [{ response, value: response.answers[question.id]! }]);
      const counts = new Map<string, number>();
      const texts: FeedbackQuestionReport['texts'] = [];
      for (const { response, value } of given) {
        if (question.type === 'text') texts.push({ attemptId: response.attemptId, name: response.name, text: String(value) });
        else if (question.type === 'yes_no') counts.set(value === true ? 'yes' : 'no', (counts.get(value === true ? 'yes' : 'no') ?? 0) + 1);
        else for (const key of Array.isArray(value) ? value : [String(value)]) counts.set(key, (counts.get(key) ?? 0) + 1);
      }
      const keys = question.type === 'stars' ? [1, 2, 3, 4, 5].map(String)
        : question.type === 'scale' ? Array.from({ length: question.max }, (_, index) => String(index + 1))
          : question.type === 'yes_no' ? ['yes', 'no']
            : question.type === 'choice' ? question.options.map(({ id }) => id) : [];
      const numeric = given.flatMap(({ value }) => typeof value === 'number' ? [value] : []);
      return {
        id: question.id, type: question.type, text: question.text, answered: given.length,
        average: question.type === 'stars' || question.type === 'scale' ? mean(numeric) : null,
        max: question.type === 'stars' ? 5 : question.type === 'scale' ? question.max : null,
        options: keys.map((key) => ({
          key, label: question.type === 'choice' ? optionText.get(key) ?? null : null, count: counts.get(key) ?? 0,
          percent: given.length ? Math.round(100 * (counts.get(key) ?? 0) / given.length) : 0,
        })),
        texts,
      };
    }),
    byDate: groups((response) => response.createdAt.toISOString().slice(0, 10)).map(({ key, count, average }) => ({ date: key, count, average }))
      .sort((a, b) => a.date.localeCompare(b.date)),
    byDepartment: groups((response) => response.department).map(({ key, count, average }) => ({ department: key, count, average }))
      .sort((a, b) => b.count - a.count || (a.department ?? '').localeCompare(b.department ?? '')),
    rows: responses.map(({ attemptId, userId, name, department, createdAt, answers }) => ({ attemptId, userId, name, department, createdAt, answers })),
  };
}
