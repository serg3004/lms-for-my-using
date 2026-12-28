import { letter, type CustomTexts } from '../../common/custom-texts.js';

/** PR 505: the notice sent after a sign-in by QR. It has no link, no code and no address. */
export function buildQrLoginMail(locale: string | null | undefined, params: { firstName: string; device: string }, own?: CustomTexts) {
  return letter('mail_new_sign_in', locale, params, own);
}
