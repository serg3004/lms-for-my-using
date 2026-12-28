import { describe, expect, it } from 'vitest';

import { filmScenes, sceneDuration } from './scenes.js';

const block = (type: string, content: Record<string, unknown>, hidden = false) => ({ key: type, type, schemaVersion: 1, title: null, hidden, content });

describe('the film of a longread', () => {
  const chapters = [
    { key: 'a', title: 'Открытие', hidden: false, blocks: [
      block('paragraph', { runs: [{ text: 'Проверьте ' }, { text: 'свет.' }] }),
      block('list', { ordered: false, items: [{ level: 1, runs: [{ text: 'Касса' }] }, { level: 1, runs: [{ text: 'Зал' }] }] }),
      block('divider', {}), block('exercise', {}), block('paragraph', { runs: [] }, true),
    ] },
    { key: 'b', title: 'Скрытая', hidden: true, blocks: [] },
  ];

  it('goes from the name through visible chapters and blocks to the goodbye', () => {
    const scenes = filmScenes('Смена', chapters, 'Спасибо!');
    expect(scenes.map((scene) => [scene.kind, scene.say])).toEqual([
      ['title', 'Смена'], ['chapter', 'Открытие'], ['block', 'Проверьте свет.'], ['block', 'Касса Зал'], ['end', 'Спасибо!'],
    ]);
  });

  it('holds a long text longer and a faster reading shorter', () => {
    const long = { kind: 'title' as const, title: '', say: 'а'.repeat(200) };
    expect(sceneDuration(long, 1)).toBeGreaterThan(sceneDuration(long, 1.25));
    expect(sceneDuration({ ...long, say: '' }, 1)).toBe(3200);
  });
});
