import { describe, expect, it } from 'vitest';
import { newEditorQuestion, type EditorQuestion } from './editorModel.js';
import { previewProblems, previewQuestions } from './previewModel.js';

const choice = (patch: Partial<EditorQuestion> = {}): EditorQuestion => ({
  ...newEditorQuestion(), text: '<p>Вопрос</p>',
  options: [{ id: 'a', text: 'Да', imageUrl: null, isCorrect: true }, { id: 'b', text: 'Нет', imageUrl: null, isCorrect: false }], ...patch,
});

describe('preview problems', () => {
  it('has nothing to report for a filled test', () => {
    expect(previewProblems({ title: 'Тест', settingsValid: true, questions: [choice()] })).toEqual([]);
  });

  it('names an empty new test: no title and no questions', () => {
    expect(previewProblems({ title: ' ', settingsValid: true, questions: [] }).map((problem) => problem.kind)).toEqual(['title', 'noQuestions']);
  });

  it('points an empty question to its card with its number', () => {
    const empty = choice({ id: 'q2', text: null, options: [{ id: 'x', text: null, imageUrl: null, isCorrect: false }, { id: 'y', text: 'Б', imageUrl: null, isCorrect: false }] });
    expect(previewProblems({ title: 'Тест', settingsValid: true, questions: [choice(), empty] })).toEqual([
      { kind: 'emptyText', tab: 'questions', questionId: 'q2', number: 2 },
      { kind: 'emptyOption', tab: 'questions', questionId: 'q2', number: 2 },
      { kind: 'noAnswer', tab: 'questions', questionId: 'q2', number: 2 },
    ]);
  });

  it('does not ask a survey for a correct answer', () => {
    expect(previewProblems({ title: 'Опрос', settingsValid: true, survey: true, questions: [choice({ options: [{ id: 'a', text: 'Да', imageUrl: null, isCorrect: false }] })] })).toEqual([]);
  });

  it('leaves a question with a broken key out and marks empty text and options', () => {
    const broken = choice({ id: 'b1', type: 'ordering', options: [], definition: { type: 'ordering', items: [], correctOrder: [] } as never });
    const { shown, position } = previewQuestions([choice({ text: null, options: [{ id: 'x', text: null, imageUrl: null, isCorrect: true }] }), broken], { text: 'Нет текста', option: 'Пусто' });
    expect(position).toEqual([0, -1]);
    expect(shown).toHaveLength(1);
    expect(shown[0]!.text).toContain('Нет текста');
    expect(shown[0]!.options[0]!.text).toBe('Пусто');
  });
});
