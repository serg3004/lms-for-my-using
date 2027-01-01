import i18next, { type BackendModule } from 'i18next';
import { initReactI18next } from 'react-i18next';

import ruCommon from './locales/ru/common.json';

export const DEFAULT_LOCALE = 'ru';

export const supportedLocales = ['ru', 'en', 'kk', 'zh'] as const;

// Russian is the default and the fallback, so it arrives with the app. The other languages are separate
// files that are fetched when somebody switches to them.
const otherLanguages: Partial<Record<string, () => Promise<{ default: object }>>> = {
  en: () => import('./locales/en/common.json'),
  kk: () => import('./locales/kk/common.json'),
  zh: () => import('./locales/zh/common.json'),
};

const languageFiles: BackendModule = {
  type: 'backend',
  init: () => undefined,
  read: (language, _namespace, done) => {
    const load = otherLanguages[language];
    if (!load) return done(null, {});
    void load().then((file) => done(null, file.default as Record<string, unknown>), (error: Error) => done(error, false));
  },
};

void i18next.use(languageFiles).use(initReactI18next).init({
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  supportedLngs: [...supportedLocales],
  partialBundledLanguages: true,
  resources: { [DEFAULT_LOCALE]: { translation: ruCommon } },
  interpolation: {
    escapeValue: false,
  },
});
