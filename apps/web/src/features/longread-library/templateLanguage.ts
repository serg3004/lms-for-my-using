import type { TemplateLanguage } from '../../shared/api/longreads.js';

/** The language a ready-made template is written in: the interface language when a template exists in it, otherwise Russian. */
export const templateLanguage = (language: string): TemplateLanguage => {
  const code = language.slice(0, 2).toLowerCase();
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
};
