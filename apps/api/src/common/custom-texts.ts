import type { PrismaService } from '../database/prisma.service.js';
import { LETTER_TEXTS, type LetterKey } from './letter-texts.js';

/** Stage 28.10: the own wording of letters and notices of an organization. */
export const TEXT_LANGS = ['ru', 'en', 'kk', 'zh'] as const;
export type TextLang = (typeof TEXT_LANGS)[number];
export type CustomText = { title?: string; body?: string };
export type CustomTexts = Record<string, Partial<Record<TextLang, CustomText>>>;

export function textLang(locale: string | null | undefined): TextLang {
  const code = (locale ?? '').toLowerCase().slice(0, 2);
  return code === 'en' || code === 'kk' || code === 'zh' ? code : 'ru';
}

export function fillText(template: string, values: Record<string, unknown>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_match, key: string) => {
    const value = values[key];
    return typeof value === 'string' || typeof value === 'number' ? String(value) : '—';
  });
}

/** A letter filled with its values: the organization's wording where it has one, the standard one elsewhere. */
export function letter(key: LetterKey, locale: string | null | undefined, values: Record<string, unknown>, own: CustomTexts = {}) {
  const standard = LETTER_TEXTS[key][textLang(locale)];
  const changed = own[key]?.[textLang(locale)];
  return { subject: fillText(changed?.title || standard.title, values), text: fillText(changed?.body || standard.body, values) };
}

/** What the organization wrote itself. A failure to read it never stops a letter: the standard one goes out. */
export async function loadCustomTexts(prisma: PrismaService, organizationId: string): Promise<CustomTexts> {
  try {
    const organization = await prisma.organization.findUnique({ where: { id: organizationId }, select: { noticeTexts: true } });
    const value: unknown = organization?.noticeTexts;
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as CustomTexts) : {};
  } catch {
    return {};
  }
}
