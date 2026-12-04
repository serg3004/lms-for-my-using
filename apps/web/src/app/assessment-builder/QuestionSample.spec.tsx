// @vitest-environment jsdom
import '../../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

import { QuestionSample } from './QuestionSample.js';
import { newEditorQuestion, type EditorQuestion } from './editorModel.js';

const render = (question: EditorQuestion) => renderToStaticMarkup(<QuestionSample question={question} />);
const option = (text: string | null) => ({ id: crypto.randomUUID(), text, imageUrl: null, isCorrect: false });

describe('sample of a question (PR 621)', () => {
  it('shows the options of a choice question with the mark of its type', () => {
    const single = render({ ...newEditorQuestion(), options: [option('Каска'), option(null)] });
    expect(single).toContain('Так увидит сотрудник');
    expect(single).toContain('Каска');
    expect(single).toContain('○');
    expect(render({ ...newEditorQuestion(), type: 'multiple_choice', options: [option('Каска')] })).toContain('☐');
  });

  it('shows ordering, matching and short answer without any control that can be filled', () => {
    const ordering = render({ ...newEditorQuestion(), type: 'ordering', definition: { type: 'ordering', items: [{ id: 'a', text: 'Первый шаг' }, { id: 'b', text: 'Второй шаг' }], correctOrder: ['b', 'a'] } });
    expect(ordering.indexOf('Второй шаг')).toBeLessThan(ordering.indexOf('Первый шаг'));
    const matching = render({ ...newEditorQuestion(), type: 'matching', definition: { type: 'matching', left: [{ id: 'l', text: 'Каска' }], right: [{ id: 'r', text: 'Голова' }], correctPairs: [{ leftId: 'l', rightId: 'r' }] } });
    expect(matching).toContain('Каска');
    expect(matching).toContain('Голова');
    const short = render({ ...newEditorQuestion(), type: 'short_answer', definition: { type: 'short_answer', acceptedAnswers: ['да'], caseSensitive: false, whitespace: 'trim' } });
    expect(short).toContain('Ваш ответ');
    expect(`${ordering}${matching}${short}`).not.toMatch(/<(input|select|textarea)/);
  });
});
