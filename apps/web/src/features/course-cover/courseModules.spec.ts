import { describe, expect, it } from 'vitest';

import { courseReadiness, groupModules } from './courseModules.js';

const lesson = (id: string, order: number, sectionTitle: string | null, status = 'draft') => ({ id, order, sectionTitle, status });

describe('course modules and readiness (stage 27.5)', () => {
  it('groups lessons by module in lesson order and keeps lessons without a module together', () => {
    const groups = groupModules([lesson('c', 2, 'Касса'), lesson('a', 0, null), lesson('b', 1, 'Касса'), lesson('d', 3, ' ')]);
    expect(groups.map((g) => [g.title, g.lessons.map((l) => l.id)])).toEqual([[null, ['a']], ['Касса', ['b', 'c']], [null, ['d']]]);
  });

  it('marks what is missing before publication', () => {
    expect(courseReadiness({ title: 'Курс', description: null }, [lesson('a', 0, null)]).filter((c) => !c.ok).map((c) => c.key)).toEqual(['description', 'published']);
    expect(courseReadiness({ title: 'Курс', description: 'Текст' }, [lesson('a', 0, null, 'published')]).every((c) => c.ok)).toBe(true);
  });
});
