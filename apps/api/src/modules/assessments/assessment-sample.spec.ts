import { questionDefinitionSchema } from '@lms/shared/assessment-question-types';
import { buildSampleContent } from './assessment-sample.js';
import { saveAssessmentEditorSchema } from './assessments.schemas.js';

const images = { extinguisher: '38800000-0000-4000-8000-000000000001.png', plan: '38800000-0000-4000-8000-000000000002.png', helmet: '38800000-0000-4000-8000-000000000003.png' };

describe('sample test "Безопасность на рабочем месте"', () => {
  it('has ten valid questions of every kind with pictures', () => {
    const content = buildSampleContent(images);
    const parsed = saveAssessmentEditorSchema.parse({ revision: '2026-12-04T00:00:00.000Z', action: 'publish', confirmPublished: false, content });
    expect(parsed.content.questions).toHaveLength(10);
    expect(new Set(content.questions.map((question) => question.type))).toEqual(new Set(['single_choice', 'multiple_choice', 'true_false', 'matching', 'ordering', 'fill_blank', 'short_answer', 'image_drop', 'card_sort']));
    for (const question of content.questions) if (question.definition) expect(() => questionDefinitionSchema.parse(question.definition)).not.toThrow();
    expect(content.questions.reduce((sum, question) => sum + question.points, 0)).toBe(20);
  });

  it('is still valid without pictures: the picture questions turn into plain ones', () => {
    const content = buildSampleContent(null);
    saveAssessmentEditorSchema.parse({ revision: '2026-12-04T00:00:00.000Z', action: 'publish', confirmPublished: false, content });
    expect(content.questions).toHaveLength(10);
    expect(content.questions.some((question) => question.type === 'image_drop')).toBe(false);
    expect(JSON.stringify(content)).not.toContain('"kind":"file"');
  });
});
