import { createCourseSchema, updateCourseSchema } from './courses.schemas.js';
import { createLessonSchema, updateLessonSchema } from '../lessons/lessons.schemas.js';

describe('course cover and lesson module (stage 27.5)', () => {
  const base = { organizationId: '10000000-0000-4000-8000-000000000001', title: 'Курс', slug: 'kurs' };

  it('accepts a palette colour and an icon, or none', () => {
    expect(createCourseSchema.parse({ ...base, color: 'green', coverIcon: 'shield' })).toMatchObject({ color: 'green', coverIcon: 'shield' });
    expect(createCourseSchema.parse(base)).not.toHaveProperty('color');
    expect(updateCourseSchema.parse({ color: null, coverIcon: null })).toEqual({ color: null, coverIcon: null });
  });

  it('refuses a colour or an icon outside the lists', () => {
    expect(() => createCourseSchema.parse({ ...base, color: 'magenta' })).toThrow();
    expect(() => updateCourseSchema.parse({ coverIcon: 'rocket' })).toThrow();
  });

  it('keeps the module of a lesson trimmed, non-empty and removable', () => {
    const lesson = { organizationId: base.organizationId, courseId: '10000000-0000-4000-8000-000000000002', title: 'Урок', slug: 'urok' };
    expect(createLessonSchema.parse({ ...lesson, sectionTitle: '  Касса ' }).sectionTitle).toBe('Касса');
    expect(() => createLessonSchema.parse({ ...lesson, sectionTitle: '  ' })).toThrow();
    expect(updateLessonSchema.parse({ sectionTitle: null })).toEqual({ sectionTitle: null });
  });
});
