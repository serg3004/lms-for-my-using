import { letter, type CustomTexts } from '../../common/custom-texts.js';

/** PR 488: the notice sent after a user changes their own password, in the user's language. It has no link and no password. */
export function buildPasswordChangedMail(locale: string | null | undefined, params: { firstName: string; at: Date }, own?: CustomTexts) {
  const when = params.at.toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
  return letter('mail_password_changed', locale, { firstName: params.firstName, when }, own);
}
