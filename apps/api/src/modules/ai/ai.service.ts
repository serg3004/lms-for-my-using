import { BadGatewayException, ForbiddenException, HttpException, HttpStatus, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import {
  AI_CONSENT_VERSION, AI_FEATURES, aiAskInputSchema, aiProfileSchema, aiSettingsInputSchema, defaultAiProfile,
  type AiAnimationDraft, type AiAnimationInput, type AiDraft, type AiDraftInput, type AiFeature, type AiProfile, type AiSettings, type AiStatus, type AiUsage,
} from '@lms/shared/ai';

import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { redactPersonalData } from './ai-redact.js';
import { AI_PROVIDER, AiUnavailableError, type AiProvider } from './ai.provider.js';

const PROVIDER_TIMEOUT_MS = 30_000;
const RECENT_LIMIT = 20;
const features = (list: string[]): AiFeature[] => AI_FEATURES.filter((feature) => list.includes(feature));
const startOfMonth = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
const startOfDay = (now: Date) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));

type Actor = { id: string; organizationId: string };
type Asker = Actor & { roles: readonly string[]; firstName?: string; lastName?: string };

const USAGE_DAYS = 14;
const CONTEXT_TITLES = 30;
const DEFAULT_INSTRUCTION = 'You help people of one organization with training. Answer briefly and only from the materials and courses of the organization. If the answer is not there, say so.';
const profileOf = (row: { profile: unknown } | null): AiProfile => {
  const parsed = aiProfileSchema.safeParse(row?.profile);
  return parsed.success ? parsed.data : defaultAiProfile;
};

/**
 * PR 560: the one door to AI. Every request passes the same checks (a provider exists, the organization has agreed and switched
 * it on, the function is allowed, the limits have room), is written to a journal that holds counts only, and returns a draft.
 * The text sent, the answer and the key are never stored or logged here; what the provider returns goes to the caller and nowhere else.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    @Inject(AI_PROVIDER) private readonly provider: AiProvider,
  ) {}

  private async row(organizationId: string) {
    return this.prisma.organizationAiSettings.findUnique({ where: { organizationId } });
  }

  private consentCurrent(row: { consentVersion: number | null; consentAt: Date | null } | null): boolean {
    return Boolean(row?.consentAt && row.consentVersion === AI_CONSENT_VERSION);
  }

  /** What the editor may show: nothing at all unless a provider exists, the organization agreed and switched it on. */
  async status(organizationId: string): Promise<AiStatus> {
    const row = await this.row(organizationId);
    if (!row?.enabled || !this.consentCurrent(row)) return { available: false, features: [] };
    const allowed = features(row.features).filter((feature) => feature === 'image_animation' ? Boolean(this.provider.animate) : this.provider.configured);
    return { available: allowed.length > 0, features: allowed };
  }

  async settings(organizationId: string): Promise<AiSettings> {
    const row = await this.row(organizationId);
    const by = row?.consentBy ? await this.prisma.user.findFirst({ where: { id: row.consentBy, organizationId }, select: { id: true, firstName: true, lastName: true } }) : null;
    const [materials, courses] = await Promise.all([
      this.prisma.courseMaterial.count({ where: { organizationId, deletedAt: null } }),
      this.prisma.course.count({ where: { organizationId, deletedAt: null } }),
    ]);
    return {
      enabled: row?.enabled ?? false,
      features: features(row?.features ?? []),
      monthlyLimit: row?.monthlyLimit ?? 200,
      dailyUserLimit: row?.dailyUserLimit ?? 20,
      consent: {
        accepted: Boolean(row?.consentAt), current: this.consentCurrent(row), version: row?.consentVersion ?? null,
        at: row?.consentAt?.toISOString() ?? null, by: by ? { id: by.id, name: `${by.firstName} ${by.lastName}`.trim() } : null,
      },
      providerConfigured: this.provider.configured || Boolean(this.provider.animate),
      consentVersion: AI_CONSENT_VERSION,
      profile: profileOf(row),
      sources: { materials, courses },
    };
  }

  /** Only an administrator reaches this. Switching on needs the agreement (given now or still valid for the current text). */
  async saveSettings(actor: Actor, body: unknown): Promise<AiSettings> {
    const input = aiSettingsInputSchema.parse(body);
    const existing = await this.row(actor.organizationId);
    if (input.enabled && !input.consent) throw new ForbiddenException('The organization must agree to send selected text or images to an outside service before AI is switched on');
    // The agreement is recorded once per text version; unticking it withdraws it.
    const consent = !input.consent
      ? { consentVersion: null, consentAt: null, consentBy: null }
      : this.consentCurrent(existing) ? {} : { consentVersion: AI_CONSENT_VERSION, consentAt: new Date(), consentBy: actor.id };
    const data = { enabled: input.enabled, features: input.features, monthlyLimit: input.monthlyLimit, dailyUserLimit: input.dailyUserLimit, ...consent, ...(input.profile ? { profile: input.profile } : {}) };
    await this.prisma.organizationAiSettings.upsert({ where: { organizationId: actor.organizationId }, create: { organizationId: actor.organizationId, ...data }, update: data });
    await this.auditLog.record({
      organizationId: actor.organizationId, actorId: actor.id, action: 'ai.settings_changed', targetType: 'organization', targetId: actor.organizationId,
      summary: input.enabled ? 'Switched AI on' : 'Switched AI off',
      metadata: { enabled: input.enabled, features: input.features, monthlyLimit: input.monthlyLimit, dailyUserLimit: input.dailyUserLimit, consent: input.consent, ...(input.profile ? { profile: { name: input.profile.name, style: input.profile.style, model: input.profile.model, languages: input.profile.languages, sources: input.profile.sources, roles: input.profile.roles, noPersonalData: input.profile.noPersonalData, instructionChars: input.profile.instruction.length } } : {}) },
    });
    return this.settings(actor.organizationId);
  }

  async usage(organizationId: string, now = new Date()): Promise<AiUsage> {
    const row = await this.row(organizationId);
    const since = startOfMonth(now);
    const from = new Date(startOfDay(now).getTime() - (USAGE_DAYS - 1) * 86_400_000);
    const [grouped, recent, daily] = await Promise.all([
      this.prisma.aiRequestLog.groupBy({ by: ['feature'], where: { organizationId, createdAt: { gte: since }, outcome: { not: 'refused' } }, _count: { _all: true } }),
      this.prisma.aiRequestLog.findMany({ where: { organizationId }, orderBy: { createdAt: 'desc' }, take: RECENT_LIMIT }),
      this.prisma.aiRequestLog.findMany({ where: { organizationId, createdAt: { gte: from }, outcome: { not: 'refused' } }, select: { createdAt: true } }),
    ]);
    const perDay = new Map<string, number>();
    for (const entry of daily) { const key = entry.createdAt.toISOString().slice(0, 10); perDay.set(key, (perDay.get(key) ?? 0) + 1); }
    const days = Array.from({ length: USAGE_DAYS }, (_, index) => { const date = new Date(from.getTime() + index * 86_400_000).toISOString().slice(0, 10); return { date, count: perDay.get(date) ?? 0 }; });
    const people = await this.prisma.user.findMany({ where: { organizationId, id: { in: [...new Set(recent.flatMap((entry) => (entry.userId ? [entry.userId] : [])))] } }, select: { id: true, firstName: true, lastName: true } });
    const names = new Map(people.map((person) => [person.id, `${person.firstName} ${person.lastName}`.trim()]));
    const byFeature: Partial<Record<AiFeature, number>> = {};
    for (const group of grouped) if ((AI_FEATURES as readonly string[]).includes(group.feature)) byFeature[group.feature as AiFeature] = group._count._all;
    return {
      days,
      month: { used: Object.values(byFeature).reduce((sum, count) => sum + count, 0), limit: row?.monthlyLimit ?? 200, byFeature },
      recent: recent.map((entry) => ({
        id: entry.id, at: entry.createdAt.toISOString(), feature: entry.feature as AiFeature, outcome: entry.outcome as 'ok' | 'refused' | 'error',
        inputChars: entry.inputChars, outputChars: entry.outputChars, durationMs: entry.durationMs,
        user: entry.userId ? { id: entry.userId, name: names.get(entry.userId) ?? '' } : null,
      })),
    };
  }

  /** The reservation and the limits are decided under one lock per organization, so parallel requests cannot overspend. */
  private async reserve(actor: Actor, feature: AiFeature, inputSize: number, now: Date): Promise<string> {
    const outcome = await this.prisma.$transaction(async (tx): Promise<{ id: string } | { refusal: string; status: HttpStatus }> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`ai:${actor.organizationId}`}))`;
      const row = await tx.organizationAiSettings.findUnique({ where: { organizationId: actor.organizationId } });
      if (!row?.enabled || !this.consentCurrent(row)) return { refusal: 'AI is switched off for this organization', status: HttpStatus.FORBIDDEN };
      if (!features(row.features).includes(feature)) return { refusal: 'This AI function is not allowed for this organization', status: HttpStatus.FORBIDDEN };
      const spent = { outcome: { not: 'refused' } };
      const [month, today] = await Promise.all([
        tx.aiRequestLog.count({ where: { organizationId: actor.organizationId, createdAt: { gte: startOfMonth(now) }, ...spent } }),
        tx.aiRequestLog.count({ where: { organizationId: actor.organizationId, userId: actor.id, createdAt: { gte: startOfDay(now) }, ...spent } }),
      ]);
      if (month >= row.monthlyLimit) return { refusal: 'The monthly AI limit of the organization is used up', status: HttpStatus.TOO_MANY_REQUESTS };
      if (today >= row.dailyUserLimit) return { refusal: 'The daily AI limit of this user is used up', status: HttpStatus.TOO_MANY_REQUESTS };
      // Counted as spent from now on; becomes "ok" when the provider answers.
      return tx.aiRequestLog.create({ data: { organizationId: actor.organizationId, userId: actor.id, feature, provider: this.provider.id, outcome: 'error', inputChars: inputSize }, select: { id: true } });
    });
    if ('id' in outcome) return outcome.id;
    await this.prisma.aiRequestLog.create({ data: { organizationId: actor.organizationId, userId: actor.id, feature, provider: this.provider.id, outcome: 'refused', inputChars: inputSize } });
    throw new HttpException(outcome.refusal, outcome.status);
  }

  /**
   * Stage 27.20: a question to the helper. The organization decides who may ask (profile roles; an administrator always may),
   * what the helper may read (titles of courses and materials), and whether names, mail and phones are replaced by labels.
   * Nothing is saved except the journal row (counts only).
   */
  async ask(actor: Asker, body: unknown, now = new Date()): Promise<AiDraft> {
    const input = aiAskInputSchema.parse(body);
    if (!this.provider.configured) throw new ServiceUnavailableException('AI is not connected');
    const row = await this.row(actor.organizationId);
    const profile = profileOf(row);
    if (!actor.roles.includes('admin') && !actor.roles.some((role) => (profile.roles as readonly string[]).includes(role))) {
      throw new ForbiddenException('The helper is not available for your role');
    }
    const logId = await this.reserve(actor, 'ask', input.text.length, now);
    const started = Date.now();
    try {
      const names = [actor.firstName ?? '', actor.lastName ?? '', `${actor.firstName ?? ''} ${actor.lastName ?? ''}`];
      const clean = (text: string) => (profile.noPersonalData ? redactPersonalData(text, names) : text);
      const context = await this.context(actor.organizationId, profile);
      const result = await Promise.race([
        this.provider.run({
          feature: 'ask', text: clean(input.text), ...(input.language ? { language: input.language } : {}),
          persona: { name: profile.name, style: profile.style, model: profile.model, instruction: profile.instruction || DEFAULT_INSTRUCTION, languages: profile.languages },
          ...(context ? { context } : {}),
          ...(input.history ? { history: input.history.map((turn) => ({ role: turn.role, text: clean(turn.text) })) } : {}),
        }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), PROVIDER_TIMEOUT_MS).unref()),
      ]);
      await this.prisma.aiRequestLog.update({ where: { id: logId }, data: { outcome: 'ok', outputChars: result.text.length, durationMs: Date.now() - started } });
      return { draft: true, text: result.text };
    } catch (error) {
      await this.prisma.aiRequestLog.update({ where: { id: logId }, data: { durationMs: Date.now() - started } }).catch(() => undefined);
      this.logger.warn(`AI request failed (feature=ask, kind=${error instanceof AiUnavailableError ? 'unavailable' : 'error'})`);
      if (error instanceof AiUnavailableError) throw new ServiceUnavailableException('AI is not connected');
      throw new BadGatewayException('The AI service did not answer');
    }
  }

  /** Totals of the whole organization, with no names: how many assignments are done or overdue and how the tests went. */
  private async results(organizationId: string): Promise<string[]> {
    const live = { organizationId, deletedAt: null };
    const [completed, open, overdue, tests] = await Promise.all([
      this.prisma.assignment.count({ where: { ...live, status: 'completed' } }),
      this.prisma.assignment.count({ where: { ...live, status: 'assigned' } }),
      this.prisma.assignment.count({ where: { ...live, status: 'assigned', dueAt: { lt: new Date() } } }),
      this.prisma.assessmentAttempt.aggregate({ where: { organizationId, status: 'completed' }, _avg: { percentage: true }, _count: true }),
    ]);
    return [`results: assignments completed ${completed}, open ${open}, of them overdue ${overdue}; test attempts ${tests._count}, average score ${Math.round(tests._avg.percentage ?? 0)}%`];
  }

  /** Titles and totals only: what the organization allows the helper to read, never the content of a material or any personal data. */
  private async context(organizationId: string, profile: AiProfile): Promise<string> {
    const [courses, materials] = await Promise.all([
      profile.sources.courses ? this.prisma.course.findMany({ where: { organizationId, deletedAt: null }, select: { title: true }, orderBy: { title: 'asc' }, take: CONTEXT_TITLES }) : [],
      profile.sources.materials ? this.prisma.courseMaterial.findMany({ where: { organizationId, deletedAt: null }, select: { title: true }, orderBy: { title: 'asc' }, take: CONTEXT_TITLES }) : [],
    ]);
    const results = profile.sources.results ? await this.results(organizationId) : [];
    const lines = [...results, ...courses.map((item) => `course: ${item.title}`), ...materials.map((item) => `material: ${item.title}`)];
    return lines.join('\n');
  }

  async animate(actor: Actor, input: AiAnimationInput, now = new Date()): Promise<AiAnimationDraft> {
    if (!this.provider.animate) throw new ServiceUnavailableException('AI animation is not connected');
    const logId = await this.reserve(actor, input.feature, input.image.length, now);
    const started = Date.now();
    try {
      const webp = await this.provider.animate(input);
      await this.prisma.aiRequestLog.update({ where: { id: logId }, data: { outcome: 'ok', outputChars: webp.length, durationMs: Date.now() - started } });
      return { draft: true, webp };
    } catch {
      await this.prisma.aiRequestLog.update({ where: { id: logId }, data: { durationMs: Date.now() - started } }).catch(() => undefined);
      this.logger.warn('AI image animation failed');
      throw new BadGatewayException('The AI service did not answer');
    }
  }

  /** Returns a draft for a person to check. Nothing about the text or the answer is kept. */
  async draft(actor: Actor, input: AiDraftInput, now = new Date()): Promise<AiDraft> {
    if (!this.provider.configured) throw new ServiceUnavailableException('AI is not connected');
    const logId = await this.reserve(actor, input.feature, input.text.length, now);
    const started = Date.now();
    try {
      const result = await Promise.race([
        this.provider.run({ feature: input.feature, text: input.text, ...(input.language ? { language: input.language } : {}) }),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), PROVIDER_TIMEOUT_MS).unref()),
      ]);
      await this.prisma.aiRequestLog.update({ where: { id: logId }, data: { outcome: 'ok', outputChars: result.text.length, durationMs: Date.now() - started } });
      return { draft: true, text: result.text };
    } catch (error) {
      await this.prisma.aiRequestLog.update({ where: { id: logId }, data: { durationMs: Date.now() - started } }).catch(() => undefined);
      // Only the kind of failure is logged: a provider's message can quote the text or the key.
      this.logger.warn(`AI request failed (feature=${input.feature}, kind=${error instanceof AiUnavailableError ? 'unavailable' : 'error'})`);
      if (error instanceof AiUnavailableError) throw new ServiceUnavailableException('AI is not connected');
      throw new BadGatewayException('The AI service did not answer');
    }
  }
}
