import type { TFunction } from 'i18next';

import { customFieldsPayload, languageOf, missingRequired, toFormValues, type FormValues } from '../user-fields/model.js';
import type { UserFieldView } from '../../shared/api/userFields.js';
import { apiRequest } from '../../shared/apiClient.js';
import { updateCurrentUserPreferences, updateOwnProfile, type OwnProfile } from '../../shared/api/auth.js';
import type { CurrentUser } from '../../shared/api/types.js';

const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{3,23}[0-9]$/;

export type Identity = { lastName: string; firstName: string; email: string; position: string };
export const identityOf = (user: CurrentUser | null | undefined): Identity => ({ lastName: user?.lastName ?? '', firstName: user?.firstName ?? '', email: user?.email ?? '', position: user?.position ?? '' });

/** What the form holds; «Save» sends all of it. */
export type ProfileDraft = { identity: Identity; locale: string; tone: number | null; phone: string; timezone: string; aboutMe: string; custom: FormValues };

export const draftOf = (user: CurrentUser | null): ProfileDraft => ({ identity: identityOf(user), locale: user?.locale ?? 'ru', tone: user?.avatarColor ?? null, phone: '', timezone: '', aboutMe: '', custom: {} });

type Saving = { draft: ProfileDraft; profile: OwnProfile; user: CurrentUser | null; renamed: boolean; fields: UserFieldView[] };

/** Why the form cannot be sent: the phone field is marked, other reasons are a line under the button. */
export function problemOf({ draft, renamed, fields }: Saving, language: string, t: TFunction): { field: 'phone' } | { text: string } | null {
  const phone = draft.phone.trim();
  if (phone && !PHONE_PATTERN.test(phone)) return { field: 'phone' };
  const { firstName, lastName, email } = draft.identity;
  if (renamed && [firstName, lastName, email].some((value) => !value.trim())) return { text: t('profilePage.namesRequired') };
  const missing = missingRequired(fields, draft.custom, languageOf(language));
  return missing.length > 0 ? { text: t('userFields.requiredMissing', { fields: missing.join(', ') }) } : null;
}

/** The update of a person takes the whole card, so what is not edited here is sent back as it is. */
async function rename(user: CurrentUser, { identity, timezone }: ProfileDraft) {
  const position = identity.position.trim() && identity.position !== (user.position ?? '') ? { position: identity.position.trim() } : {};
  await apiRequest(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({
    email: identity.email.trim(), firstName: identity.firstName.trim(), lastName: identity.lastName.trim(), status: 'active', locale: user.locale, timezone,
    ...(user.middleName ? { middleName: user.middleName } : {}), ...(user.shift ? { shift: user.shift } : {}), ...position,
  }) });
}

/** The language of the interface and the colour of the avatar; answers what was changed. */
async function savePreferences(user: CurrentUser | null, { locale, tone }: ProfileDraft) {
  const newLocale = user && locale !== user.locale ? locale : undefined;
  const newTone = tone !== null && tone !== (user?.avatarColor ?? null) ? tone : undefined;
  if (newLocale || newTone !== undefined) await updateCurrentUserPreferences({ ...(newLocale ? { locale: newLocale } : {}), ...(tone !== null ? { avatarColor: tone } : {}) });
  return { newLocale, toneChanged: newTone !== undefined };
}

export async function storeProfile({ draft, profile, user, renamed, fields }: Saving) {
  if (renamed && user) await rename(user, draft);
  const customFields = customFieldsPayload(fields, draft.custom, toFormValues(profile.customFields));
  const next = await updateOwnProfile({ version: profile.version, phone: draft.phone.trim() || null, timezone: draft.timezone, aboutMe: draft.aboutMe.trim() || null, ...(customFields ? { customFields } : {}) });
  const { newLocale, toneChanged } = await savePreferences(user, draft);
  const sessionChanged = renamed || Boolean(newLocale) || toneChanged || next.phone !== profile.phone || next.timezone !== profile.timezone;
  return { next, newLocale, sessionChanged };
}
