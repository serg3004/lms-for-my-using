// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { parseVisualBlock } from '@lms/shared/longread-visual';
import { newVisualContent } from '../longread-visual/model.js';
import { VisualBlock } from '../longread-visual/VisualBlocks.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const content = { title: 'Late delivery', steps: [
  { id: id(1), speaker: 'Client', text: 'Where is my order?', choices: [
    { id: id(11), label: 'Check it', feedback: 'The client calms down.', outcome: 'good', next: id(2) },
    { id: id(12), label: 'Not my job', feedback: 'The client is angry.', outcome: 'bad', next: null },
  ] },
  { id: id(2), speaker: 'Client', text: 'Thank you.', choices: [] },
] };
let root: Root, container: HTMLDivElement;
beforeEach(() => { Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true }); container = document.createElement('div'); document.body.append(container); root = createRoot(container); });
afterEach(async () => { await act(async () => root.unmount()); container.remove(); });
const press = async (label: string) => { await act(async () => { [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === label)!.click(); }); };
const screen = () => container.querySelector('.lsc-screen')!.textContent;

describe('choice scenario', () => {
  it('shows what an answer leads to, goes on to the next situation and starts over', async () => {
    await act(async () => root.render(<VisualBlock type="scenario" content={content} />));
    expect(screen()).toContain('Where is my order?');
    await press('Check it');
    expect(screen()).toContain('The client calms down.');
    expect(screen()).not.toContain('Not my job');
    await press('Дальше');
    expect(screen()).toContain('Thank you.');
    expect(screen()).toContain('Верных решений: 1 из 1.');
    await press('Пройти заново');
    await press('Not my job');
    expect(screen()).toContain('Конец сценария');
    expect(screen()).toContain('Верных решений: 0 из 1.');
  });

  it('accepts the starting content and refuses an answer that leads nowhere', () => {
    expect(parseVisualBlock('scenario', newVisualContent('scenario'))).not.toBeNull();
    const broken = structuredClone(content);
    broken.steps[0]!.choices[0]!.next = id(99);
    expect(parseVisualBlock('scenario', broken)).toBeNull();
  });
});
