// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';

import { displayQuestionTitle, newEditorQuestion, questionTitleFromText, retitleQuestion } from './editorModel.js';

describe('question title without a title field (PR 620)', () => {
  it('takes the first words of the text without markup and cuts a long one', () => {
    expect(questionTitleFromText('<p>Что делать <strong>при пожаре</strong>?</p>')).toBe('Что делать при пожаре ?'.replace(' ?', '?'));
    expect(questionTitleFromText(null)).toBe('');
    const long = questionTitleFromText(`<p>${'слово '.repeat(40)}</p>`);
    expect(long.length).toBeLessThanOrEqual(80);
    expect(long.endsWith('…')).toBe(true);
  });

  it('follows the text for a new question and keeps a title the author set earlier', () => {
    const fresh = newEditorQuestion();
    expect(retitleQuestion(fresh, '<p>Первый вопрос</p>')).toBe('Первый вопрос');
    const followed = { ...fresh, title: 'Первый вопрос', text: '<p>Первый вопрос</p>' };
    expect(retitleQuestion(followed, '<p>Другой текст</p>')).toBe('Другой текст');
    const manual = { ...fresh, title: 'Порядок действий', text: '<p>Расставьте шаги</p>' };
    expect(retitleQuestion(manual, '<p>Новый текст</p>')).toBe('Порядок действий');
  });

  it('never returns an empty title: stored, then text, then the fallback', () => {
    const question = newEditorQuestion();
    expect(displayQuestionTitle(question, 'Вопрос 3')).toBe('Вопрос 3');
    expect(displayQuestionTitle({ ...question, text: '<p>Текст</p>' }, 'Вопрос 3')).toBe('Текст');
    expect(displayQuestionTitle({ ...question, title: 'Свой', text: '<p>Текст</p>' }, 'Вопрос 3')).toBe('Свой');
  });
});
