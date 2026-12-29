// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { NumberAnswer, withinLimits, type Measure } from './NumberAnswer.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key }) }));

function mount(measure: Measure) {
  const host = document.createElement('div');
  document.body.append(host);
  act(() => createRoot(host).render(<NumberAnswer label="Temperature" measure={measure} disabled={false} />));
  return host.querySelector('input')!;
}
const type = (input: HTMLInputElement, value: string) => act(() => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const enter = (input: HTMLInputElement) => act(() => { input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); });

describe('NumberAnswer (plan 28.11, 9)', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('saves a number typed with a comma and tells whether it is within the limits', () => {
    const onSave = vi.fn();
    const input = mount({ min: 2, max: 6, unit: '°C', value: null, onSave });
    type(input, '7,5');
    enter(input);
    expect(onSave).toHaveBeenCalledWith(7.5, false);
  });

  it('does not save an empty, unchanged or unreadable value', () => {
    const onSave = vi.fn();
    const input = mount({ value: 4, onSave });
    for (const value of ['', '4', 'abc']) { type(input, value); enter(input); }
    expect(onSave).not.toHaveBeenCalled();
  });

  it('shows the verdict of a saved number only where there are limits', () => {
    mount({ min: 2, max: 6, value: 4, onSave: vi.fn() });
    expect(document.querySelector('[role="status"]')!.textContent).toContain('checklists.number.ok');
    document.body.innerHTML = '';
    mount({ value: 4, onSave: vi.fn() });
    expect(document.querySelector('[role="status"]')).toBeNull();
  });

  it('treats a limit as inside', () => {
    expect(withinLimits(6, 2, 6)).toBe(true);
    expect(withinLimits(2, 2, null)).toBe(true);
    expect(withinLimits(1.9, 2)).toBe(false);
  });
});
