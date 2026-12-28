import { describe, expect, it } from 'vitest';

import { checklistFrom, testFrom } from './autoBuild.js';

const run = (text: string) => [{ text }];
const chapter = (blocks: Array<{ type: string; content: Record<string, unknown>; hidden?: boolean }>) => ({
  key: 'c', title: 'Открытие смены', hidden: false,
  blocks: blocks.map((block, index) => ({ key: String(index), schemaVersion: 1, title: null, hidden: false, ...block })),
});

describe('auto build from a longread', () => {
  it('makes sheet items from the lines of lists, nested ones too', () => {
    const material = checklistFrom([chapter([
      { type: 'list', content: { items: [{ level: 1, runs: run('Проверить свет') }] } },
      { type: 'accordion', content: { items: [{ blocks: [{ type: 'list', content: { items: [{ level: 1, runs: run('Открыть кассу') }] } }] }] } },
      { type: 'list', hidden: true, content: { items: [{ level: 1, runs: run('Скрытое') }] } },
    ])]);
    expect(material!.sections).toEqual([{ title: 'Открытие смены', items: [expect.objectContaining({ text: 'Проверить свет' }), expect.objectContaining({ text: 'Открыть кассу' })] }]);
    expect(checklistFrom([chapter([{ type: 'paragraph', content: { runs: run('Только текст') } }])])).toBeNull();
  });

  it('asks about the longest word of a sentence and offers two other words', () => {
    const material = testFrom([chapter([
      { type: 'paragraph', content: { runs: run('Перед открытием проверьте огнетушители в зале.') } },
      { type: 'note', content: { runs: run('Касса считается дважды каждое утро.') } },
    ])], (sentence) => `Слово? ${sentence}`);
    const [first] = material!.questions;
    expect(first!.text).toBe('Слово? Перед открытием проверьте _____ в зале.');
    expect(first!.options).toHaveLength(3);
    expect(first!.options.filter((option) => option.isCorrect).map((option) => option.text)).toEqual(['огнетушители']);
  });

  it('has nothing to build from a longread without sentences', () => {
    expect(testFrom([chapter([{ type: 'heading', content: { runs: run('Глава') } }])], String)).toBeNull();
  });
});
