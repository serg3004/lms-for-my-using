// @vitest-environment jsdom
import '../../i18n/index.js';
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { videoContentSchema } from '@lms/shared/longread-media';
import { longreadTranslationFields } from '@lms/shared/longread-translations';
import { MediaPlayer } from './MediaPlayback.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const question = { id: id(1), at: 5, question: 'What comes first?', explanation: 'Safety first.', options: [{ id: id(2), label: 'Switch off', correct: true }, { id: id(3), label: 'Open', correct: false }] };
const content = videoContentSchema.parse({ source: 'url', url: 'https://cdn.example.com/a.mp4', questions: [question] });
let root: Root, container: HTMLDivElement;
beforeEach(() => {
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(async () => undefined);
  container = document.createElement('div'); document.body.append(container); root = createRoot(container);
});
afterEach(async () => { await act(async () => root.unmount()); container.remove(); vi.restoreAllMocks(); });
const at = async (seconds: number) => {
  const video = container.querySelector('video')!;
  Object.defineProperty(video, 'currentTime', { configurable: true, value: seconds });
  await act(async () => { video.dispatchEvent(new Event('timeupdate')); });
};
const press = async (label: string) => { await act(async () => { [...container.querySelectorAll<HTMLButtonElement>('button')].find((button) => button.textContent === label)!.click(); }); };

describe('questions inside a video', () => {
  it('stops at the second of the question, tells the answer and goes on once', async () => {
    await act(async () => root.render(<MediaPlayer type="video" content={content} />));
    await at(2);
    expect(container.textContent).not.toContain('What comes first?');
    await at(6);
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
    await press('Open');
    expect(container.textContent).toContain('Неверно. Правильный ответ: Switch off');
    expect(container.textContent).toContain('Safety first.');
    await press('Смотреть дальше');
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    await at(8);
    expect(container.textContent).not.toContain('What comes first?');
  });

  it('needs exactly one right answer and offers its texts for translation', () => {
    const two = { ...question, options: question.options.map((option) => ({ ...option, correct: true })) };
    expect(videoContentSchema.safeParse({ ...content, questions: [two] }).success).toBe(false);
    const fields = longreadTranslationFields({ anchor: 'a', title: 'T', blocks: [{ id: id(9), type: 'video', schemaVersion: 1, content }] });
    expect(fields.map((field) => [field.source, field.max])).toEqual(expect.arrayContaining([['What comes first?', 300], ['Switch off', 200], ['Safety first.', 600]]));
  });
});
