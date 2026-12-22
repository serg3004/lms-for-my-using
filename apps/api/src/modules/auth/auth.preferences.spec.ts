import { defaultHelperPrefs } from '@lms/shared/helper';

import { currentUserSchema, updatePreferencesSchema } from './auth.schemas.js';

describe('own preferences (stage 27.20)', () => {
  it('accepts the language, the helper choice, or both, but not nothing', () => {
    expect(updatePreferencesSchema.parse({ locale: 'kk' })).toEqual({ locale: 'kk' });
    expect(updatePreferencesSchema.parse({ helper: defaultHelperPrefs })).toEqual({ helper: defaultHelperPrefs });
    expect(updatePreferencesSchema.safeParse({}).success).toBe(false);
  });

  it('refuses an unknown helper, an effect, an emoji or a size out of range, and extra fields', () => {
    for (const bad of [{ mascot: 'dog' }, { clickFx: 'fire' }, { emoji: '💩' }, { size: 3 }, { size: 0.1 }, { volume: 2 }, { extra: 1 }]) {
      expect(updatePreferencesSchema.safeParse({ helper: { ...defaultHelperPrefs, ...bad } }).success).toBe(false);
    }
    expect(updatePreferencesSchema.safeParse({ locale: 'ru', other: 1 }).success).toBe(false);
  });

  it('lets the current user carry the helper choice, and not require it', () => {
    const user = { id: '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e5f', organizationId: '3f1c2d4e-5a6b-4c7d-8e9f-0a1b2c3d4e60', email: 'a@b.co', firstName: 'A', lastName: 'B', middleName: null, position: null, shift: null, phone: null, status: 'active', locale: 'ru', timezone: 'Asia/Almaty', mustChangePassword: false, roles: ['learner'] };
    expect(currentUserSchema.safeParse(user).success).toBe(true);
    expect(currentUserSchema.parse({ ...user, helper: defaultHelperPrefs }).helper).toEqual(defaultHelperPrefs);
  });
});
