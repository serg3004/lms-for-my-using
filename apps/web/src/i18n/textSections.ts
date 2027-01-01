import en from './locales/en/common.json';
import kk from './locales/kk/common.json';
import ru from './locales/ru/common.json';
import zh from './locales/zh/common.json';

type Texts = typeof ru;
const files = { en: en as unknown as Texts, ru, kk: kk as unknown as Texts, zh: zh as unknown as Texts };
const pick = <K extends keyof Texts>(file: Texts, keys: K[]) => Object.fromEntries(keys.map((key) => [key, file[key]])) as Pick<Texts, K>;

/** One section of the texts in all four languages (for the checks of the texts). */
export const section = <K extends keyof Texts>(key: K) => ({ en: files.en[key], ru: files.ru[key], kk: files.kk[key], zh: files.zh[key] });

/** Several top-level sections together, in all four languages. */
export const sections = <K extends keyof Texts>(...keys: K[]) => ({ en: pick(files.en, keys), ru: pick(files.ru, keys), kk: pick(files.kk, keys), zh: pick(files.zh, keys) });
