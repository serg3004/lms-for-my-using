// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ItemLesson } from './ItemLesson.js';
import { emptyTestRemedial, lessonDays, remedialSetting, savedRemedial } from './remedial.js';
import { SheetLesson } from './SheetLesson.js';
import { TestRemedialSettings } from './TestRemedialCard.js';

const list = vi.fn<(query: unknown) => Promise<unknown>>().mockResolvedValue({ items: [{ id: 'l1', title: 'Fire safety' }], total: 1 });
vi.mock('../../shared/api/longreads.js', () => ({ listLongreads: (query: unknown) => list(query) }));
vi.mock('react-i18next', () => ({
  initReactI18next: { type: '3rdParty', init: () => undefined },
  useTranslation: () => ({ t: (key: string, fallback?: string, values?: Record<string, string>) => (fallback ?? key).replace('{{topic}}', values?.topic ?? '') }),
}));
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mount(node: React.ReactNode) {
  const host = document.createElement('div');
  document.body.append(host);
  await act(async () => { createRoot(host).render(node); });
  return host;
}
const choose = (select: HTMLSelectElement, value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(select, value);
  select.dispatchEvent(new Event('change', { bubbles: true }));
});

const sheet = { taskOnFail: false, taskDueDays: 3, taskAssigneeId: null, remedialLongreadId: null, remedialDueDays: 7, remedialRecheck: true };
const graded = { assessment: {} };

describe('lessons after a mistake (plan 28.11, 1)', () => {
  afterEach(() => { document.body.innerHTML = ''; list.mockClear(); });

  it('offers a lesson for any mistake and one for each topic of the test', async () => {
    const onChange = vi.fn();
    const host = await mount(<TestRemedialSettings document={graded} survey={false} questions={[{ topic: 'Fire' }, { topic: 'Fire ' }, { topic: null }]} value={undefined} onChange={onChange} />);
    const selects = [...host.querySelectorAll('select')];
    expect(selects).toHaveLength(2);
    expect(host.textContent).toContain('Topic “Fire”');
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ status: 'published' }));
    choose(selects[0]!, 'l1');
    expect(onChange).toHaveBeenLastCalledWith({ ...emptyTestRemedial(), longreadId: 'l1' });
    choose(selects[1]!, 'l1');
    expect(onChange).toHaveBeenLastCalledWith({ ...emptyTestRemedial(), topics: { Fire: 'l1' } });
  });

  it('keeps a chosen lesson that the list does not show, with its term and repeat', async () => {
    const onChange = vi.fn();
    const host = await mount(<TestRemedialSettings document={graded} survey={false} questions={[]} value={{ ...emptyTestRemedial(), longreadId: 'gone' }} onChange={onChange} />);
    expect(host.querySelector('select')!.value).toBe('gone');
    act(() => { host.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click(); });
    expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ recheck: false }));
  });

  it('shows nothing for a survey, an unsaved test or a test inside a longread', async () => {
    for (const props of [{ document: graded, survey: true }, { document: null, survey: false }, { document: { assessment: { isLongreadExercise: true } }, survey: false }]) {
      const host = await mount(<TestRemedialSettings {...props} questions={[]} value={undefined} onChange={() => undefined} />);
      expect(host.textContent).toBe('');
    }
  });

  it('sets the lesson of a sheet and of one criterion', async () => {
    const onSheet = vi.fn();
    const onItem = vi.fn();
    const host = await mount(<SheetLesson value={sheet} disabled={false} onChange={onSheet} />);
    choose(host.querySelector('select')!, 'l1');
    expect(onSheet).toHaveBeenLastCalledWith({ ...sheet, remedialLongreadId: 'l1' });
    const item = await mount(<ItemLesson value="l1" onChange={onItem} />);
    choose(item.querySelector('select')!, '');
    expect(onItem).toHaveBeenLastCalledWith(null);
  });

  it('reads the draft first and sends nothing when nothing was set', () => {
    const set = { ...emptyTestRemedial(), longreadId: 'l1' };
    expect(savedRemedial({ assessment: { remedial: emptyTestRemedial() }, draft: { settings: { remedial: set } } })).toBe(set);
    expect(savedRemedial({ assessment: {}, draft: null })).toBeUndefined();
    expect(remedialSetting(undefined)).toEqual({});
    expect(lessonDays('0')).toBe(1);
    expect(lessonDays('900')).toBe(365);
  });
});
