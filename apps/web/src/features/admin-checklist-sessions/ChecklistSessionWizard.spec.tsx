import '../../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTranslation } from 'react-i18next';

import { ChecklistSessionWizard } from './ChecklistSessionWizard.js';

const reactMocks = vi.hoisted(() => ({ useState: vi.fn() }));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return { ...actual, useState: reactMocks.useState };
});

function useStateAtCalls(overrides: Record<number, unknown>) {
  let callCount = 0;
  reactMocks.useState.mockImplementation((initialState: unknown) => {
    callCount++;
    return [callCount in overrides ? overrides[callCount] : initialState, vi.fn()];
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

function Wrapper({ fixedObserver }: { fixedObserver?: { id: string; firstName: string; lastName: string; email: string; position: null } } = {}) {
  const { t } = useTranslation();
  return <ChecklistSessionWizard fixedObserver={fixedObserver} onClose={vi.fn()} onCreated={vi.fn()} open={true} t={t} />;
}

describe('ChecklistSessionWizard', () => {
  it('renders a closed wizard dialog with a numbered step tracker', () => {
    reactMocks.useState.mockImplementation((initialState: unknown) => [initialState, vi.fn()]);
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('<dialog');
    expect(html).toContain('ds-wizard-dialog');
    expect(html).toContain('aria-current="step"');
  });

  // PR 303: useState call order -- 1 step; 2-7 learners (search, its debounced copy, results, selected,
  // lookup, attempt); 8-11 observer (search, debounced, results, selected); 12-15 checklists (list,
  // chosen id, loaded, failed); 16-21 schedule (mode, time, location, grouping, duration, drafts).
  // What is not set keeps its default.
  it('shows the timezone line when scheduling for later', () => {
    useStateAtCalls({ 1: 2, 16: 'later' });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('Часовой пояс:');
  });

  it('hides the timezone line for "start now" -- nothing for it to disambiguate', () => {
    useStateAtCalls({ 1: 2, 16: 'now' });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).not.toContain('Часовой пояс:');
  });

  // PR 318: the picklist row's control used to render centred (global.css's `input { width: 100% }`
  // stretched the radio/checkbox itself), pushing the participant's name to the row's right edge
  // and wrapping it. Call 10 is the observer results per the useState-order comment above.
  it('renders each observer picklist row as name and email, not a single wrapped string', () => {
    useStateAtCalls({ 10: [{ id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'olga@example.invalid', position: null }] });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('ds-wizard-dialog__picklist-name');
    expect(html).toContain('ds-wizard-dialog__picklist-email');
    expect(html).toContain('Olga Observer');
    expect(html).toContain('olga@example.invalid');
  });

  // PR 326: 4 learner results, 5 selected learners (Map), 11 selected observer, 14 checklists loaded.
  const olga = { id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'olga@example.invalid', position: null };
  const leo = { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'leo@example.invalid', position: null };

  it('shows the chosen observer as a card with a change button instead of the radio list (PR 326)', () => {
    useStateAtCalls({ 10: [olga], 11: olga });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('Olga Observer');
    expect(html).toContain('Сменить наблюдателя');
    expect(html).not.toContain('type="radio"');
  });

  it('pins the caller as observer without a search or change action in observer mode (PR 331)', () => {
    useStateAtCalls({ 4: [olga, leo] });
    const html = renderToStaticMarkup(<Wrapper fixedObserver={olga} />);
    expect(html).toContain('Olga Observer');
    expect(html).toContain('Эту сессию проведёте вы.');
    expect(html).not.toContain('Сменить наблюдателя');
    expect(html).not.toContain('Найти наблюдателя');
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
  });

  it('never offers the chosen observer as an employee of the same session (PR 326)', () => {
    useStateAtCalls({ 4: [olga, leo], 11: olga });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('Leo Learner');
    expect(html.match(/type="checkbox"/g)).toHaveLength(1);
  });

  it('renders each selected employee as a removable chip with the running count (PR 326)', () => {
    useStateAtCalls({ 4: [leo], 5: new Map([[leo.id, leo]]) });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('Убрать: Leo Learner');
    expect(html).toContain('1 из 100');
  });

  it('disables the remaining checkboxes once the server batch limit is reached (PR 326)', () => {
    const selected = new Map(Array.from({ length: 100 }, (_, index) => [`l-${index}`, { ...leo, id: `l-${index}` }]));
    useStateAtCalls({ 4: [leo], 5: selected });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('Достигнут лимит');
    expect(html).toMatch(/<input[^>]*disabled=""[^>]*type="checkbox"/);
  });

  it('explains when there are no published checklists instead of an empty list (PR 326)', () => {
    useStateAtCalls({ 1: 1, 14: true });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('Опубликованных чек-листов пока нет');
  });

  it('shows an independently labelled appointment and duration for each selected employee', () => {
    const second = { ...leo, id: 'learner-2', firstName: 'Mira' };
    useStateAtCalls({ 1: 2, 5: new Map([[leo.id, leo], [second.id, second]]), 19: 'individual' });
    const html = renderToStaticMarkup(<Wrapper />);
    expect(html).toContain('<legend>Leo Learner</legend>');
    expect(html).toContain('<legend>Mira Learner</legend>');
    expect(html.match(/type="datetime-local"/g)).toHaveLength(2);
    expect(html.match(/type="number"/g)).toHaveLength(2);
    expect(html).toContain('Часовой пояс:');
    expect(html).not.toContain('name="scheduleMode"');
  });
});
