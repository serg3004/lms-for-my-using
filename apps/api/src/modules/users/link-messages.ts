import { letter, loadCustomTexts, type CustomTexts } from '../../common/custom-texts.js';

/**
 * PR 572: texts of the two link messages (install the app, open one check), the same for the e-mail and the Telegram
 * bot. A text carries a link and the first name only: no password, no code, no data of other people.
 */
type Values = { firstName: string; link: string };

export function linkTexts(locale: string | null | undefined, own?: CustomTexts) {
  const install = (values: Values) => letter('mail_install_link', locale, values, own);
  const session = (values: Values) => letter('mail_session_link', locale, values, own);
  return {
    installSubject: install({ firstName: '', link: '' }).subject,
    sessionSubject: session({ firstName: '', link: '' }).subject,
    install: (values: Values) => install(values).text,
    session: (values: Values) => session(values).text,
  };
}

/** The texts for one person, with the wording their organization has set. */
export async function linkTextsFor(db: Parameters<typeof loadCustomTexts>[0], user: { organizationId: string; locale?: string | null }) {
  return linkTexts(user.locale, await loadCustomTexts(db, user.organizationId));
}
