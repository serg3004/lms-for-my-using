import { describe, expect, it } from 'vitest';

import type { EffectiveDepartmentManager } from '../../shared/api/department-managers.js';
import { formatManagerUserName, managersOfType, sortManagersForDisplay } from './managers.js';

const manager = (id: string, type: 'DIRECT' | 'FUNCTIONAL', isPrimary = false) => ({ id, type, isPrimary }) as EffectiveDepartmentManager;

describe('department managers', () => {
  it('shows the name, or the mail when there is no name', () => {
    expect(formatManagerUserName({ firstName: 'Aidar', lastName: null, email: 'a@example.com' })).toBe('Aidar');
    expect(formatManagerUserName({ firstName: '', lastName: null, email: 'a@example.com' })).toBe('a@example.com');
  });

  it('splits by type and puts the primary one first', () => {
    const all = [manager('1', 'DIRECT'), manager('2', 'FUNCTIONAL'), manager('3', 'DIRECT', true)];
    expect(sortManagersForDisplay(managersOfType(all, 'DIRECT')).map((item) => item.id)).toEqual(['3', '1']);
  });
});
