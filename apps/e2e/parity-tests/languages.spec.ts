import type { Browser } from '@playwright/test';
import { stateFor, test } from './lib/signed-in.js';
import { allowedWords, dataPhrases, hasCyrillic } from './lib/allowed-words.js';
import { settle } from './lib/baseline.js';
import { words } from './lib/match.js';
import { openApp, routeState, viewportOf } from './lib/page.js';
import { viewRole } from './lib/people.js';
import { appRoutes, languages, views, type RefScreen } from './lib/reference.js';

// Check 4, languages: no interface text left in Russian in English and Chinese, nothing left untranslated in Kazakh, and no bare translation key in any language.
const keyLike = /^[a-z][a-zA-Z0-9_-]*(\.[a-zA-Z0-9_-]+)+$/;
// Words in «guillemets» or “quotes” quote a name or a title of the Russian interface (the «What's new» texts do), they are not interface text of this language.
const withoutData = (line: string) => dataPhrases.reduce((text, phrase) => text.replaceAll(phrase, ' '), line.replace(/[«“][^»”]*[»”]/g, ' '));
// Chinese is written without spaces, so a name next to it would stick to it: Han characters are taken out before the words are split.
const own = (line: string) => words(withoutData(line).replace(/\p{Script=Han}/gu, ' ')).filter((word) => hasCyrillic(word) && !allowedWords.has(word));
/** Words that are the same in Russian and Kazakh interface text. */
const kazakhLoanwords = new Set(['сертификат', 'дашборд', 'аккаунт', 'аналитика', 'студия', 'профиль', 'лонгрид', 'материал', 'прогресс', 'экспорт', 'модель', 'режим', 'антивирус', 'мин', 'команда', 'телефон', 'файл', 'мб', 'код']);
const textLines = (text: string) => [...new Set(text.split('\n').map((line) => line.trim().replace(/\s+/g, ' ')).filter((line) => line.length > 1))];

/** The lines of text of a screen in a language; null when the page does not exist. The language is the one in the person's profile, so the answer of "who am I" is changed. */
async function read(browser: Browser, view: RefScreen, language: string): Promise<string[] | null> {
  const context = await browser.newContext({ storageState: await stateFor(browser, viewRole(view)), viewport: viewportOf(1366), locale: 'ru-RU' });
  try {
    await context.route('**/api/v1/auth/me', async (route) => {
      const response = await route.fetch();
      const body = (await response.json()) as { data?: { locale?: string }; locale?: string };
      (body.data ?? body).locale = language;
      await route.fulfill({ response, json: body });
    });
    const page = await context.newPage();
    await openApp(page, appRoutes[view.id]!);
    if ((await routeState(page)) === 'notFound') return null;

    return textLines(await page.evaluate(() => document.body.innerText));
  } finally {
    await context.close();
  }
}

for (const view of views) {
  for (const language of languages) {
    test(`языки: ${view.id} ${language}`, async ({ browser }) => {
      const now = await read(browser, view, language);
      if (!now) return settle(`languages/${view.id}/${language}`, { gaps: ['страница не найдена (404)'] });
      const gaps = now.filter((line) => keyLike.test(line)).map((line) => `ключ без перевода: ${line}`);
      if (language === 'en' || language === 'zh') gaps.push(...now.filter((line) => own(line).length > 0).map((line) => `русский текст: ${line}`));
      if (language === 'kk') {
        const russian = new Set((await read(browser, view, 'ru')) ?? []);
        // Kazakh keeps some loanwords as they are (kazakhLoanwords): any other Russian word that is the same in both languages is not translated.
        gaps.push(...now.filter((line) => russian.has(line) && own(line).some((word) => !kazakhLoanwords.has(word))).map((line) => `не переведено: ${line}`));
      }
      settle(`languages/${view.id}/${language}`, { gaps: [...new Set(gaps)].sort() });
    });
  }
}
