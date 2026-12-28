// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';

import { fieldPlace, insertText } from './emoji.js';

describe('emoji insertion', () => {
  it('types the sign at the cursor of an input and tells the listeners', () => {
    const input = document.createElement('input');
    input.value = 'ab';
    document.body.append(input);
    input.setSelectionRange(1, 1);
    const heard = vi.fn();
    input.addEventListener('input', heard);
    insertText(fieldPlace(input)!, '🔥');
    expect(input.value).toBe('a🔥b');
    expect(heard).toHaveBeenCalledOnce();
  });

  it('keeps a field within its length limit', () => {
    const input = document.createElement('input');
    input.value = 'ab';
    input.maxLength = 2;
    document.body.append(input);
    insertText(fieldPlace(input)!, '🔥');
    expect(input.value).toBe('ab');
  });

  it('ignores buttons, check boxes, read-only fields and the fields of a window', () => {
    const box = document.createElement('input');
    box.type = 'checkbox';
    const locked = document.createElement('textarea');
    locked.readOnly = true;
    const dialog = document.createElement('dialog');
    const inside = document.createElement('input');
    dialog.append(inside);
    document.body.append(box, locked, dialog);
    for (const target of [box, locked, inside, document.createElement('button'), null]) expect(fieldPlace(target)).toBeNull();
  });
});
