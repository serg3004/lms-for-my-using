// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { SignatureBlock } from './SignatureBlock.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
vi.mock('react-i18next', () => ({ useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }) }));
const context = { clearRect: vi.fn(), fillText: vi.fn(), beginPath: vi.fn(), moveTo: vi.fn(), lineTo: vi.fn(), stroke: vi.fn() };
HTMLCanvasElement.prototype.getContext = (() => context) as unknown as typeof HTMLCanvasElement.prototype.getContext;
HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';

function mount(node: React.ReactElement) {
  const host = document.createElement('div');
  document.body.append(host);
  act(() => createRoot(host).render(node));
  return host;
}
const button = (key: string) => [...document.querySelectorAll('button')].find((item) => item.textContent === key)!;
const typeName = (value: string) => act(() => {
  const input = document.querySelector('input')!;
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
});
const pointer = (type: string) => act(() => {
  document.querySelector('canvas')!.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: 5, clientY: 5 }));
});

describe('SignatureBlock (plan 28.11, 9)', () => {
  afterEach(() => { document.body.innerHTML = ''; });

  it('needs both a name and a drawing, then sends them', async () => {
    const onSign = vi.fn(async () => undefined);
    mount(<SignatureBlock onSign={onSign} />);
    pointer('pointerdown');
    pointer('pointermove');
    pointer('pointerup');
    expect(button('checklists.sign.save').disabled).toBe(true);
    typeName(' Anna Lee ');
    await act(async () => { button('checklists.sign.save').click(); });
    expect(onSign).toHaveBeenCalledWith({ signature: 'data:image/png;base64,AAAA', signerName: 'Anna Lee' });
  });

  it('writes the name for whoever cannot draw, and the drawing can be erased', () => {
    mount(<SignatureBlock onSign={vi.fn(async () => undefined)} />);
    typeName('Anna');
    act(() => button('checklists.sign.typed').click());
    expect(context.fillText).toHaveBeenCalled();
    expect(button('checklists.sign.save').disabled).toBe(false);
    act(() => button('checklists.sign.clear').click());
    expect(button('checklists.sign.save').disabled).toBe(true);
  });

  it('shows a saved signature, offers to sign again, and is silent when there is nothing to show or sign', () => {
    mount(<SignatureBlock signature="data:image/png;base64,AAAA" signerName="Anna" signedAt="2026-12-29T10:00:00Z" onSign={vi.fn(async () => undefined)} />);
    expect(document.querySelector('canvas')).toBeNull();
    act(() => button('checklists.sign.again').click());
    expect(document.querySelector('canvas')).not.toBeNull();
    document.body.innerHTML = '';
    expect(mount(<SignatureBlock />).textContent).toBe('');
  });
});
