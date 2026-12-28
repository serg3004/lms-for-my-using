import { BadRequestException, Injectable } from '@nestjs/common';

import { loadCustomTexts, TEXT_LANGS, type CustomText, type CustomTexts, type TextLang } from '../../common/custom-texts.js';
import { LETTER_TEXTS, LETTERS_WITH_LINK, type LetterKey } from '../../common/letter-texts.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { APP_NOTICE_TEXTS } from './app-notice-texts.js';
import { NOTICE_TEXTS } from './notice-texts.js';
import type { NotificationTextInput } from './notification-texts.schemas.js';

export type NotificationText = {
  key: string;
  kind: 'letter' | 'notice';
  /** The names that may be written as {{name}} in this text. */
  placeholders: string[];
  /** Those that must stay: a letter without its link is useless. */
  required: string[];
  standard: Record<TextLang, CustomText>;
  custom: Partial<Record<TextLang, CustomText>>;
};

const namesIn = (texts: Array<string | undefined>) => [...new Set(texts.flatMap((text) => [...(text ?? '').matchAll(/\{\{(\w+)\}\}/g)].map((match) => match[1]!)))];

function standardTexts(): Omit<NotificationText, 'custom'>[] {
  const letters = (Object.keys(LETTER_TEXTS) as LetterKey[]).map((key) => ({
    key, kind: 'letter' as const,
    placeholders: namesIn(TEXT_LANGS.flatMap((lang) => [LETTER_TEXTS[key][lang].title, LETTER_TEXTS[key][lang].body])),
    required: LETTERS_WITH_LINK.includes(key) ? ['link'] : [],
    standard: LETTER_TEXTS[key] as Record<TextLang, CustomText>,
  }));
  return [...letters, ...noticesOf(NOTICE_TEXTS), ...noticesOf(APP_NOTICE_TEXTS)];
}

type NoticeList = Record<TextLang, Readonly<Record<string, { title: string; message: string }>>>;

function noticesOf(list: NoticeList) {
  return Object.keys(list.ru).map((key) => ({
    key, kind: 'notice' as const,
    placeholders: namesIn(TEXT_LANGS.flatMap((lang) => [list[lang][key]!.title, list[lang][key]!.message])),
    required: [] as string[],
    standard: Object.fromEntries(TEXT_LANGS.map((lang) => [lang, { title: list[lang][key]!.title, body: list[lang][key]!.message }])) as Record<TextLang, CustomText>,
  }));
}

/** Stage 28.10: the administrator's own wording of letters and notices, over the standard one. */
@Injectable()
export class NotificationTextsService {
  constructor(private readonly prisma: PrismaService, private readonly auditLog: AuditLogService = new AuditLogService(prisma)) {}

  async list(organizationId: string): Promise<{ items: NotificationText[] }> {
    const own = await loadCustomTexts(this.prisma, organizationId);
    return { items: standardTexts().map((text) => ({ ...text, custom: own[text.key] ?? {} })) };
  }

  async save(organizationId: string, actorId: string, input: NotificationTextInput) {
    const text = standardTexts().find((item) => item.key === input.key);
    if (!text) throw new BadRequestException('Unknown text');
    const unknown = namesIn([input.title, input.body]).filter((name) => !text.placeholders.includes(name));
    if (unknown.length > 0) throw new BadRequestException(`Unknown placeholder: ${unknown.join(', ')}`);
    const missing = input.body ? text.required.filter((name) => !input.body.includes(`{{${name}}}`)) : [];
    if (missing.length > 0) throw new BadRequestException(`The text must keep: ${missing.map((name) => `{{${name}}}`).join(', ')}`);

    const custom = await this.prisma.$transaction(async (tx) => {
      // Two saves of different texts must not overwrite each other.
      await tx.$queryRaw`SELECT id FROM organizations WHERE id = ${organizationId}::uuid FOR UPDATE`;
      const organization = await tx.organization.findUniqueOrThrow({ where: { id: organizationId }, select: { noticeTexts: true } });
      // Maps, not objects: the key and the language come from the request and must not be able to name a built-in property.
      const all = new Map(Object.entries((organization.noticeTexts as CustomTexts | null) ?? {}));
      const languages = new Map(Object.entries(all.get(input.key) ?? {}));
      const changed: CustomText = { ...(input.title ? { title: input.title } : {}), ...(input.body ? { body: input.body } : {}) };
      if (changed.title || changed.body) languages.set(input.lang, changed);
      else languages.delete(input.lang);
      if (languages.size > 0) all.set(input.key, Object.fromEntries(languages));
      else all.delete(input.key);
      await tx.organization.update({ where: { id: organizationId }, data: { noticeTexts: Object.fromEntries(all) } });
      return Object.fromEntries(languages);
    });
    await this.auditLog.record({
      organizationId, actorId, action: 'organization.notification_text_updated', targetType: 'organization', targetId: organizationId,
      summary: 'Changed the wording of a letter or notice', metadata: { key: input.key, lang: input.lang },
    });
    return { key: input.key, custom };
  }
}
