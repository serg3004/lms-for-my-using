// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

import '../../i18n/index.js';

import { AdminUserDialog } from './AdminUserDialog.js';
import { AdminUserForm } from './AdminUserForm.js';
import { EMPTY_USER_FORM } from './model.js';

describe('AdminUserDialog', () => {
  it('exposes an accessible dialog name, close control, and password autocomplete contract', () => {
    const html = renderToStaticMarkup(<AdminUserDialog open mode="create" form={{ ...EMPTY_USER_FORM, password: 'Secret123!' }} errors={{}} message={null} isSaving={false} onChange={vi.fn()} onErrorsChange={vi.fn()} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(html).toContain('<dialog aria-labelledby=');
    expect(html).toContain('aria-label="Закрыть"');
    expect(html).toContain('Добавить пользователя');
    expect(html).toContain('role="radiogroup"');
    expect(html).toContain('autoComplete="new-password"');
    expect(html).toContain('value="Secret123!"');
  });
  it('renders duplicate email as a field error linked to the input', () => {
    const html = renderToStaticMarkup(<AdminUserDialog open mode="create" form={EMPTY_USER_FORM} errors={{ email: 'A user with this email already exists' }} message={null} isSaving={false} onChange={vi.fn()} onErrorsChange={vi.fn()} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(html).toContain('A user with this email already exists');
    expect(html).toContain('aria-describedby="user-email-error"');
    expect(html).toContain('aria-invalid="true"');
  });
  it('keeps the API error visible and disables actions during save', () => {
    const html = renderToStaticMarkup(<AdminUserDialog open mode="edit" form={EMPTY_USER_FORM} errors={{}} message="Unable to save user" isSaving onChange={vi.fn()} onErrorsChange={vi.fn()} onSubmit={vi.fn()} onClose={vi.fn()} />);
    expect(html).toContain('Редактировать пользователя');
    expect(html).toContain('Unable to save user');
    expect(html).toContain('role="alert"');
    expect(html).toContain('disabled=""');
  });
});

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('AdminUserForm interactions', () => {
  it.each(['create', 'edit'] as const)('propagates every editable %s field and clears field errors', async (mode) => {
    const onChange = vi.fn();
    const onErrorsChange = vi.fn();
    const container = document.createElement('div');
    document.body.appendChild(container);
    await act(async () => {
      createRoot(container).render(<AdminUserForm form={EMPTY_USER_FORM} mode={mode} errors={{ firstName: 'Required', lastName: 'Required', email: 'Required', password: 'Required' }} message={null} isSaving={false} onChange={onChange} onErrorsChange={onErrorsChange} onSubmit={vi.fn()} />);
    });
    const inputs = Array.from(container.querySelectorAll<HTMLInputElement>('input:not([type="checkbox"])'));
    expect(inputs.length).toBeGreaterThan(0);
    for (const input of inputs) {
      await act(async () => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'changed');
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
    }
    expect(onChange).toHaveBeenCalled();
    expect(onErrorsChange).toHaveBeenCalled();
    onChange.mockClear();
    await act(async () => { container.querySelector<HTMLElement>('[role="radio"]')!.click(); });
    expect(onChange).toHaveBeenCalled();
    container.remove();
  });
});
