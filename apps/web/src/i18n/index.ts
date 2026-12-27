import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';

import enCommon from './locales/en/common.json';
import kkCommon from './locales/kk/common.json';
import ruCommon from './locales/ru/common.json';
import zhCommon from './locales/zh/common.json';
import { loginResources } from './loginResources.js';
import { passwordResetResources } from './passwordResetResources.js';
import { securityResources } from './securityResources.js';
import { accessResources } from './accessResources.js';
import { lookAiResources } from './lookAiResources.js';
import { portalResources } from './portalResources.js';
import { accountResources } from './accountResources.js';
import { shellResources } from './shellResources.js';
import { spacesResources } from './spacesResources.js';
import { securityPolicyResources } from './securityPolicyResources.js';
import { identityResources } from './identityResources.js';
import { telegramResources } from './telegramResources.js';
import { badgeResources } from './badgeResources.js';
import { employeeCardResources } from './employeeCardResources.js';
import { longreadOfflineResources } from './longreadOfflineResources.js';
import { pwaResources } from './pwaResources.js';
import { themeResources } from './themeResources.js';
import { qrLoginResources } from './qrLoginResources.js';
import { startPagesResources } from './startPagesResources.js';
import { userFieldsResources } from './userFieldsResources.js';
import { organizationResources } from './organizationResources.js';
import { peopleResources } from './peopleResources.js';
import { usersImportResources } from './usersImportResources.js';

export const DEFAULT_LOCALE = 'ru';

export const supportedLocales = ['ru', 'en', 'kk', 'zh'] as const;

void i18next.use(initReactI18next).init({
  lng: DEFAULT_LOCALE,
  fallbackLng: DEFAULT_LOCALE,
  resources: {
    ru: { translation: { ...ruCommon, login: loginResources.ru, passwordReset: passwordResetResources.ru, security: securityResources.ru, ...securityPolicyResources.ru, ...lookAiResources.ru, spaces: spacesResources.ru, shell: shellResources.ru, account: accountResources.ru, portal: portalResources.ru, usersImport: usersImportResources.ru, people: peopleResources.ru, userFields: userFieldsResources.ru, org: organizationResources.ru, identity: identityResources.ru, telegram: telegramResources.ru, qrLogin: qrLoginResources.ru, badge: badgeResources.ru, employeeCard: employeeCardResources.ru, pwa: pwaResources.ru, longreadOffline: longreadOfflineResources.ru, theme: themeResources.ru, startPages: startPagesResources.ru, access: accessResources.ru } },
    en: { translation: { ...enCommon, login: loginResources.en, passwordReset: passwordResetResources.en, security: securityResources.en, ...securityPolicyResources.en, ...lookAiResources.en, spaces: spacesResources.en, shell: shellResources.en, account: accountResources.en, portal: portalResources.en, usersImport: usersImportResources.en, people: peopleResources.en, userFields: userFieldsResources.en, org: organizationResources.en, identity: identityResources.en, telegram: telegramResources.en, qrLogin: qrLoginResources.en, badge: badgeResources.en, employeeCard: employeeCardResources.en, pwa: pwaResources.en, longreadOffline: longreadOfflineResources.en, theme: themeResources.en, startPages: startPagesResources.en, access: accessResources.en } },
    kk: { translation: { ...kkCommon, login: loginResources.kk, passwordReset: passwordResetResources.kk, security: securityResources.kk, ...securityPolicyResources.kk, ...lookAiResources.kk, spaces: spacesResources.kk, shell: shellResources.kk, account: accountResources.kk, portal: portalResources.kk, usersImport: usersImportResources.kk, people: peopleResources.kk, userFields: userFieldsResources.kk, org: organizationResources.kk, identity: identityResources.kk, telegram: telegramResources.kk, qrLogin: qrLoginResources.kk, badge: badgeResources.kk, employeeCard: employeeCardResources.kk, pwa: pwaResources.kk, longreadOffline: longreadOfflineResources.kk, theme: themeResources.kk, startPages: startPagesResources.kk, access: accessResources.kk } },
    zh: { translation: { ...zhCommon, login: loginResources.zh, passwordReset: passwordResetResources.zh, security: securityResources.zh, ...securityPolicyResources.zh, ...lookAiResources.zh, spaces: spacesResources.zh, shell: shellResources.zh, account: accountResources.zh, portal: portalResources.zh, usersImport: usersImportResources.zh, people: peopleResources.zh, userFields: userFieldsResources.zh, org: organizationResources.zh, identity: identityResources.zh, telegram: telegramResources.zh, qrLogin: qrLoginResources.zh, badge: badgeResources.zh, employeeCard: employeeCardResources.zh, pwa: pwaResources.zh, longreadOffline: longreadOfflineResources.zh, theme: themeResources.zh, startPages: startPagesResources.zh, access: accessResources.zh } },
  },
  interpolation: {
    escapeValue: false,
  },
});
