// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CourseCoverPicker } from '../../shared/CourseCover.js';
import { CourseDrawer } from './CourseDrawer.js';

vi.mock('../../shared/api/courses.js', () => ({ getCourse: vi.fn().mockResolvedValue({ id: 'c1', title: 'Касса', description: null, color: 'green', coverIcon: 'shield' }) }));
vi.mock('../../shared/api/lessons.js', () => ({ listLessons: vi.fn().mockResolvedValue([
  { id: 'l1', order: 0, title: 'Открытие', status: 'published', sectionTitle: 'Смена' },
  { id: 'l2', order: 1, title: 'Закрытие', status: 'draft', sectionTitle: 'Смена' },
]) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
beforeEach(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) { this.removeAttribute('open'); };
});
afterEach(() => { container?.remove(); container = undefined; });

async function render(node: React.ReactNode) {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { createRoot(container!).render(node); });
  return container;
}

describe('course drawer and cover picker (stage 27.5)', () => {
  it('shows what is missing before publication and the lessons grouped by module', async () => {
    await render(<CourseDrawer courseId="c1" onClose={() => undefined} />);
    await act(async () => { await Promise.resolve(); });
    const text = document.body.textContent ?? '';
    expect(text).toContain('Касса');
    expect(text).toContain('Смена');
    expect(document.querySelectorAll('section[aria-label] li').length).toBeGreaterThan(4);
    expect(text).toContain('○ Есть описание');
    expect(text).toContain('✓ Есть опубликованный урок');
  });

  it('reports the chosen colour and icon', async () => {
    const onChange = vi.fn();
    await render(<CourseCoverPicker color={null} icon={null} onChange={onChange} />);
    await act(async () => { container!.querySelector<HTMLInputElement>('input[aria-label="Зелёный"]')!.click(); });
    expect(onChange).toHaveBeenCalledWith({ color: 'green', coverIcon: null });
    await act(async () => { container!.querySelector<HTMLInputElement>('input[aria-label="Щит"]')!.click(); });
    expect(onChange).toHaveBeenLastCalledWith({ color: null, coverIcon: 'shield' });
  });
});
