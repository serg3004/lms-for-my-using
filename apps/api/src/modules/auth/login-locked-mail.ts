import { letter, type CustomTexts } from '../../common/custom-texts.js';

/** PR 493: the notice sent when too many failed sign-ins lock the account. It has no link, no address and no password. */
export function buildLoginLockedMail(locale: string | null | undefined, params: { firstName: string; minutes: number }, own?: CustomTexts) {
  return letter('mail_login_locked', locale, params, own);
}
