import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { APP_NOTICE_TEXTS } from './app-notice-texts.js';
import { NOTICE_COLUMNS } from './notice-channels.js';
import { NOTICE_TEXTS } from './notice-texts.js';

describe('texts of notices for e-mail and Telegram', () => {
  it.each(['ru', 'en', 'kk', 'zh'] as const)('%s repeats the web texts and covers every switchable type', (locale) => {
    const web = JSON.parse(readFileSync(join(process.cwd(), `../web/src/i18n/locales/${locale}/common.json`), 'utf8')) as { notifications: { types: Record<string, unknown> } };
    expect(Object.keys(NOTICE_TEXTS[locale]).sort()).toEqual(Object.keys(NOTICE_COLUMNS).sort());
    for (const [type, text] of Object.entries(NOTICE_TEXTS[locale])) expect(text).toEqual(web.notifications.types[type]);
  });

  // Every kind of notice the app can show must be in the editor of texts: in one list or the other.
  it.each(['ru', 'en', 'kk', 'zh'] as const)('%s lists every notice of the web so that it can be reworded', (locale) => {
    const web = JSON.parse(readFileSync(join(process.cwd(), `../web/src/i18n/locales/${locale}/common.json`), 'utf8')) as { notifications: { types: Record<string, { title?: string; title_other?: string; message: string }> } };
    const listed = { ...NOTICE_TEXTS[locale], ...APP_NOTICE_TEXTS[locale] } as Record<string, { title: string; message: string }>;
    expect(Object.keys(listed).sort()).toEqual(Object.keys(web.notifications.types).sort());
    for (const [type, text] of Object.entries(APP_NOTICE_TEXTS[locale])) {
      const shown = web.notifications.types[type]!;
      expect(text).toEqual({ title: shown.title ?? shown.title_other, message: shown.message });
    }
  });
});
