import type { Prisma } from '@prisma/client';
import type { CurrentUser } from './auth.schemas.js';

/** What is read of a person at sign-in, and what of it goes out with the session. */
export const currentUserSelect = {
  id: true,
  organizationId: true,
  email: true,
  firstName: true,
  lastName: true,
  middleName: true,
  position: true,
  shift: true,
  phone: true,
  status: true,
  locale: true,
  timezone: true,
  mustChangePassword: true,
  uiPrefs: true,
  avatarColor: true,
} as const;

export const loginUserSelect = {
  ...currentUserSelect,
  passwordHash: true,
  temporaryPasswordExpiresAt: true,
  temporaryPasswordUsedAt: true,
  loginLockedUntil: true,
  passwordChangedAt: true,
  createdAt: true,
} as const;

export type LoginUserRecord = Prisma.UserGetPayload<{ select: typeof loginUserSelect }>;

export type CurrentUserRecord = Omit<CurrentUser, 'roles' | 'helper'> & { uiPrefs?: unknown };

/** The fields of a signed-in person, without what only the sign-in itself needs. */
export function signedInRecord(user: LoginUserRecord, mustChangePassword: boolean): CurrentUserRecord {
  return {
    id: user.id,
    organizationId: user.organizationId,
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    middleName: user.middleName,
    position: user.position,
    shift: user.shift,
    phone: user.phone,
    status: user.status,
    locale: user.locale,
    timezone: user.timezone,
    avatarColor: user.avatarColor,
    mustChangePassword,
  };
}
