import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { NOTICE_COLUMNS } from './notice-channels.js';
import { NOTICE_TEXTS } from './notice-texts.js';

describe('texts of notices for e-mail and Telegram', () => {
  it.each(['ru', 'en', 'kk', 'zh'] as const)('%s repeats the web texts and covers every switchable type', (locale) => {
    const web = JSON.parse(readFileSync(join(process.cwd(), `../web/src/i18n/locales/${locale}/common.json`), 'utf8')) as { notifications: { types: Record<string, unknown> } };
    expect(Object.keys(NOTICE_TEXTS[locale]).sort()).toEqual(Object.keys(NOTICE_COLUMNS).sort());
    for (const [type, text] of Object.entries(NOTICE_TEXTS[locale])) expect(text).toEqual(web.notifications.types[type]);
  });
});
