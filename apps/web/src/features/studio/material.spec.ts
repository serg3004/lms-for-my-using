import { describe, expect, it } from 'vitest';

import { exportChecklist, exportTest, readChecklist, readTest, toEditorQuestions } from './material.js';

const item = { text: 'Выходы свободны', points: 10, isRequired: true, photoRequired: false, noteRequired: false };

describe('studio material files', () => {
  it('reads back what it wrote for a checklist, with the loose items first', () => {
    const written = exportChecklist([{ id: 'g', title: 'Зал' }], [{ ...item, groupId: 'g' }, { ...item, text: 'Свет', groupId: null }]);
    expect(readChecklist(JSON.stringify(written))).toEqual(written);
    expect(written.sections.map((section) => section.title)).toEqual(['', 'Зал']);
  });

  it('refuses a foreign, empty or damaged checklist', () => {
    for (const source of ['{', '[]', '{"format":"lms-test"}', '{"format":"lms-checklist","sections":[]}', '{"format":"lms-checklist","sections":[{"title":"a","items":[{"text":" "}]}]}']) {
      expect(readChecklist(source)).toBeNull();
    }
  });

  it('moves questions between tests with new ids', () => {
    const question = { id: 'q', bankEntryId: 'b', type: 'single_choice' as const, title: 'T', text: 'Что?', imageUrl: null, points: 2, definition: null, scoringMode: 'all_or_nothing' as const, options: [{ id: 'o', text: 'Да', imageUrl: null, isCorrect: true }] };
    const read = readTest(JSON.stringify(exportTest([question])))!;
    const [copy] = toEditorQuestions(read);
    expect(copy).toMatchObject({ type: 'single_choice', text: 'Что?', points: 2, options: [{ text: 'Да', isCorrect: true }] });
    expect(copy!.id).not.toBe('q');
    expect(copy!.options[0]!.id).not.toBe('o');
    expect(copy).not.toHaveProperty('bankEntryId');
  });

  it('refuses a question whose answer key does not match its type', () => {
    expect(readTest(JSON.stringify({ format: 'lms-test', questions: [{ type: 'matching', options: [], definition: { type: 'true_false', correctAnswer: true } }] }))).toBeNull();
    expect(readTest(JSON.stringify({ format: 'lms-test', questions: [{ type: 'essay', options: [] }] }))).toBeNull();
  });
});
