import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { CourseAccessPolicy, type CourseScopedUser } from '../course-access/public.js';
import { BUILT_IN_TEMPLATES, builtInContent, builtInId, findBuiltIn } from './longread-templates.builtin.js';
import {
  readTemplateContent, sanitizeChapters, sanitizeSettings, templateOutline, TEMPLATE_LANGUAGES, type SourceChapter, type TemplateContent, type TemplateLanguage,
} from './longread-template-content.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadsService } from './longreads.service.js';

export const MAX_ORGANIZATION_TEMPLATES = 200;
export const templateLanguageSchema = z.enum(TEMPLATE_LANGUAGES).default('ru');
export const saveTemplateSchema = z.object({
  name: z.string().trim().min(1).max(120),
  description: z.string().trim().max(500).optional(),
  language: templateLanguageSchema.optional(),
}).strict();

/** PR 598: longread templates. Ready-made ones live in the code; the organization's own are saved from a longread and used to start new ones. */
@Injectable()
export class LongreadTemplatesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly longreads: LongreadsService,
    private readonly entities: LongreadEntityService,
    private readonly policy: CourseAccessPolicy,
    private readonly auditLog: AuditLogService = new AuditLogService(prisma),
  ) {}

  /** The catalog of the author's screen language: the ready-made templates first, then the organization's own, newest first. */
  async list(user: CourseScopedUser, language: TemplateLanguage) {
    await this.longreads.ensureEnabled(user.organizationId);
    const own = await this.prisma.longreadTemplate.findMany({
      where: { organizationId: user.organizationId, deletedAt: null }, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: MAX_ORGANIZATION_TEMPLATES,
      select: { id: true, name: true, description: true, createdBy: true, createdAt: true, chapterCount: true, content: true },
    });
    const canManageAll = !this.policy.isInstructorScoped(user);
    return {
      builtIn: BUILT_IN_TEMPLATES.map((template) => {
        const content = builtInContent(template, language);
        const { name, description } = template.words[language];
        return { id: builtInId(template), name, description, accent: template.accent, icon: template.icon, art: template.art, chapterCount: content.chapters.length, ...templateOutline(content) };
      }),
      organization: own.flatMap((row) => {
        let outline: ReturnType<typeof templateOutline>;
        try { outline = templateOutline(readTemplateContent(row.content)); } catch { return []; }
        return [{
          id: row.id, name: row.name, description: row.description, chapterCount: row.chapterCount, createdAt: row.createdAt,
          canDelete: canManageAll || row.createdBy === user.id, ...outline,
        }];
      }),
    };
  }

  /** What a new longread starts from. A template of another organization, or a deleted one, is simply not found. */
  async resolve(user: CourseScopedUser, templateId: string, language: TemplateLanguage): Promise<TemplateContent> {
    const builtIn = findBuiltIn(templateId);
    if (builtIn) return builtInContent(builtIn, language);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(templateId)) throw new NotFoundException('Template not found');
    const row = await this.prisma.longreadTemplate.findFirst({ where: { id: templateId, organizationId: user.organizationId, deletedAt: null }, select: { content: true } });
    if (!row) throw new NotFoundException('Template not found');
    try { return readTemplateContent(row.content); } catch { throw new BadRequestException('The template is no longer valid'); }
  }

  /** Saves the draft of a longread as a template of the organization. Whoever may edit the longread may do this. */
  async save(user: CourseScopedUser, longreadId: string, input: z.infer<typeof saveTemplateSchema>) {
    await this.entities.assertAuthor(longreadId, user);
    const total = await this.prisma.longreadTemplate.count({ where: { organizationId: user.organizationId, deletedAt: null } });
    if (total >= MAX_ORGANIZATION_TEMPLATES) throw new ConflictException({ message: 'Too many templates', code: 'longread_templates_limit' });
    const document = await this.prisma.longreadDocument.findFirst({
      where: { longreadId, organizationId: user.organizationId, longread: { deletedAt: null } },
      select: { settings: true, chapters: { orderBy: { order: 'asc' }, select: { title: true, hidden: true, background: true, blocks: { orderBy: { order: 'asc' }, select: { type: true, schemaVersion: true, title: true, hidden: true, content: true, settings: true } } } } },
    });
    if (!document) throw new NotFoundException('Longread not found');
    let content: TemplateContent;
    try {
      content = { settings: sanitizeSettings(document.settings), chapters: sanitizeChapters(document.chapters as SourceChapter[], input.language ?? 'ru') };
    } catch { throw new BadRequestException('The longread cannot be saved as a template'); }
    const created = await this.prisma.longreadTemplate.create({
      data: {
        organizationId: user.organizationId, name: input.name, description: input.description || null, createdBy: user.id,
        chapterCount: content.chapters.length, content: content as unknown as Prisma.InputJsonObject,
      },
      select: { id: true, name: true },
    });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.template_saved', targetType: 'longread_template', targetId: created.id,
      summary: `Saved longread template ${created.name}`,
    });
    return created;
  }

  /** The administrator and the person who saved it may delete a template. Longreads made from it are not touched. */
  async remove(user: CourseScopedUser, templateId: string) {
    await this.longreads.ensureEnabled(user.organizationId);
    const row = await this.prisma.longreadTemplate.findFirst({ where: { id: templateId, organizationId: user.organizationId, deletedAt: null }, select: { id: true, name: true, createdBy: true } });
    if (!row) throw new NotFoundException('Template not found');
    if (this.policy.isInstructorScoped(user) && row.createdBy !== user.id) throw new ForbiddenException('Not allowed');
    await this.prisma.longreadTemplate.update({ where: { id: row.id }, data: { deletedAt: new Date() }, select: { id: true } });
    await this.auditLog.record({
      organizationId: user.organizationId, actorId: user.id, action: 'longread.template_deleted', targetType: 'longread_template', targetId: row.id,
      summary: `Deleted longread template ${row.name}`,
    });
    return { id: row.id };
  }
}
