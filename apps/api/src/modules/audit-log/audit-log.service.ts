import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { maskIp } from '../../common/device-info.js';
import { getTelemetryContext } from '../../common/telemetry/telemetry-context.js';
import { PrismaService } from '../../database/prisma.service.js';
import type { AuditLogQuery } from './audit-log.schemas.js';

const exportLimit = 5000;

export type AuditLogAction =
  | 'user.created'
  | 'user.updated'
  | 'user.status_changed'
  | 'user.archived'
  | 'user.profile_updated'
  | 'user.photo_changed'
  | 'user.photo_removed'
  | 'user.restored'
  | 'user.department_changed'
  | 'user.bulk_action'
  | 'user.password_reset_issued'
  | 'user.invited'
  | 'user.invitation.accepted'
  | 'user.password_changed'
  | 'user.temporary_password_issued'
  | 'user.login_locked'
  | 'user.login_unlocked'
  | 'user.view_as_started'
  | 'user.view_as_ended'
  | 'account.space_created'
  | 'account.space_updated'
  | 'account.space_archived'
  | 'account.space_restored'
  | 'account.space_admin_added'
  | 'account.space_admin_removed'
  | 'account.space_switched'
  | 'user.sessions_revoked'
  | 'user.qr_login_approved'
  | 'user.qr_login_denied'
  | 'organization.qr_login_updated'
  | 'user.badge_issued'
  | 'user.badge_revoked'
  | 'user.badge_lost'
  | 'user.badge_pin_reset'
  | 'user.badge_pin_changed'
  | 'user.badge_locked'
  | 'organization.badge_policy_updated'
  | 'organization.voice_policy_updated'
  | 'organization.employee_card_updated'
  | 'user.card_viewed'
  | 'user.card_checked'
  | 'user.inspector_revoked'
  | 'user.telegram_linked'
  | 'user.telegram_sent'
  | 'user.link_sent'
  | 'user.link_failed'
  | 'user.telegram_failed'
  | 'user.telegram_awaiting_start'
  | 'organization.login_protection_updated'
  | 'organization.password_policy_updated'
  | 'organization.security_policy_updated'
  | 'user.two_factor_enabled'
  | 'user.two_factor_disabled'
  | 'user.two_factor_reset'
  | 'user.two_factor_recovery_used'
  | 'user.sessions_revoked_all'
  | 'assignment_rule.created'
  | 'assignment_rule.updated'
  | 'assignment_rule.deleted'
  | 'assignment_rule.run'
  | 'escalation_rule.created'
  | 'escalation_rule.updated'
  | 'escalation_rule.deleted'
  | 'competency.created'
  | 'competency.updated'
  | 'competency.deleted'
  | 'competency.requirement_set'
  | 'competency.gaps_filled'
  | 'org_snapshot.created'
  | 'org_snapshot.deleted'
  | 'user_field.created'
  | 'user_field.updated'
  | 'user_field.archived'
  | 'user_field.restored'
  | 'user_field.deleted'
  | 'user_field.reordered'
  | 'user_field.template_applied'
  | 'custom_role.created'
  | 'custom_role.updated'
  | 'custom_role.archived'
  | 'custom_role.assigned'
  | 'custom_role.revoked'
  | 'membership.assigned'
  | 'membership.revoked'
  | 'organization.theme_updated'
  | 'organization.theme_reset'
  | 'course.created'
  | 'course.updated'
  | 'course.deleted'
  | 'lesson.created'
  | 'lesson.updated'
  | 'lesson.deleted'
  | 'longread.created'
  | 'ai.settings_changed'
  | 'longread.default_theme_changed'
  | 'longread.attached'
  | 'longread.archived'
  | 'longread.restored'
  | 'longread.detached' | 'longread.deleted' | 'longread.template_saved' | 'longread.template_deleted'
  | 'longread.progress_reset'
  | 'longread.updated'
  | 'longread.published'
  | 'longread.unpublished'
  | 'longread.version_restored'
  | 'organization.features_updated'
  | 'group.created'
  | 'group.updated' | 'group.deleted'
  | 'assignment.created'
  | 'assignment.due_changed' | 'assignment.progress_recorded'
  | 'assignment.deleted'
  | 'position_course.created'
  | 'position_course.updated'
  | 'position_course.archived'
  | 'position_course.restored'
  | 'checklist.created'
  | 'checklist.updated'
  | 'checklist.deleted'
  | 'checklist.copied'
  | 'checklist.bulk'
  | 'checklist.folder_created'
  | 'checklist.folder_updated'
  | 'checklist.folder_deleted'
  | 'checklist.public_access.updated'
  | 'checklist.public_access.reissued'
  | 'checklist.public_access.limit_reached'
  | 'checklist.folder_bulk_move'
  | 'checklist.folder_bulk_delete'
  | 'checklist.created_from_template'
  | 'checklist.cover_updated'
  | 'checklist.cover_removed'
  | 'checklist.photo_added'
  | 'checklist.photo_removed'
  | 'checklist.group_deleted'
  | 'checklist_instance.assigned'
  | 'checklist_instance.started_free'
  | 'checklist_result.deleted'
  | 'checklist_result.restored'
  | 'checklist_template.created'
  | 'checklist_template.updated'
  | 'checklist_template.deleted'
  | 'checklist.created_from_org_template'
  | 'checklist_item_result.reviewed'
  | 'checklist_workplace_settings.updated'
  | 'checklist_session.created'
  | 'checklist_session.bulk_created'
  | 'checklist_session.imported'
  | 'checklist_session.summary_exported'
  | 'checklist_session.repeated'
  | 'checklist_session.deleted'
  | 'checklist_session.message_sent'
  | 'checklist_report.exported'
  | 'course_report.exported'
  | 'report.exported'
  | 'report_schedule.created'
  | 'report_schedule.updated'
  | 'report_schedule.deleted'
  | 'bi_access.enabled'
  | 'bi_access.disabled'
  | 'object_access.updated'
  | 'object_comment.created'
  | 'object_comment.deleted'
  | 'material_project.created'
  | 'material_project.updated'
  | 'material_project.deleted'
  | 'material_project.member_changed'
  | 'material_project.item_deleted'
  | 'checklist_session.report_pdf_downloaded'
  | 'checklist_instance.report_pdf_downloaded'
  | 'checklist_scale.created'
  | 'checklist_scale.updated'
  | 'checklist_scale.archived'
  | 'checklist_scale.deleted'
  | 'checklist_scale.copied'
  | 'checklist_scale.default_created'
  | 'checklist_answer_set.created'
  | 'checklist_answer_set.updated'
  | 'checklist_answer_set.archived'
  | 'checklist_answer_set.deleted'
  | 'checklist_answer_set.copied'
  | 'checklist_score_revision.created'
  | 'certificate.issued'
  | 'certificate.revoked'
  // PR 304: privacy audit trail for sensitive checklist-session data. `checklist_location.accessed`
  // covers both directions -- an admin submitting a location capture on behalf of the assigned
  // observer (override write) and an admin reading another observer's exact coordinates (override
  // read); `checklist_evidence.accessed` covers a privileged viewer opening photo evidence for an
  // instance outside their own normal review assignment (not the learner, not the assigned
  // reviewer). Routine access within the normal workflow (the learner's own data, the assigned reviewer reviewing it)
  // is deliberately NOT audited here -- see docs/contracts/api/checklist-reliability.md's "Privacy, retention, audit" section.
  | 'checklist_location.accessed'
  | 'checklist_evidence.accessed'
  | 'checklist_evidence.removed'
  | 'checklist_voice_note.added'
  | 'checklist_voice_note.removed'
  | 'checklist_instance.finished'
  | 'checklist_instance.transferred'
  | 'workplace.created'
  | 'workplace.updated'
  | 'workplace.deleted'
  | 'workplace.geo_rules_updated';

export type RecordAuditLogInput = {
  organizationId: string;
  actorId: string | null;
  action: AuditLogAction;
  targetType: string;
  targetId?: string | null;
  summary: string;
  /** Never put secrets, tokens, or raw file/object keys here — this is read by any admin. */
  metadata?: Record<string, unknown>;
};

const REVIEW_LIMIT = 100;

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(private readonly prisma: PrismaService) {}

  /**
   * Best-effort write: a logging failure must never fail the mutation it describes,
   * so errors are caught and logged rather than propagated.
   */
  async record(input: RecordAuditLogInput): Promise<void> {
    try {
      await this.recordRequired(input);
    } catch (error) {
      this.logger.error(`Failed to record audit log entry (action=${input.action})`, error as Error);
    }
  }

  /** Read/export operations may require durable audit before releasing sensitive data. */
  async recordRequired(input: RecordAuditLogInput): Promise<void> {
    await this.prisma.auditLog.create({
      data: {
        organizationId: input.organizationId,
        actorId: input.actorId,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId ?? null,
        summary: input.summary,
        metadata: (input.metadata ?? undefined) as Prisma.InputJsonValue | undefined,
        ipMasked: maskIp(getTelemetryContext()?.ip),
      },
    });
  }

  async list(organizationId: string, query: AuditLogQuery) {
    const skip = (query.page - 1) * query.pageSize;
    const where = {
      organizationId,
      ...(query.action ? { action: query.action } : {}),
      ...(query.targetType ? { targetType: query.targetType } : {}),
      ...(query.actorId ? { actorId: query.actorId } : {}),
      ...(query.q ? { OR: [{ summary: { contains: query.q, mode: 'insensitive' as const } }, { action: { contains: query.q, mode: 'insensitive' as const } }] } : {}),
      ...(query.from || query.to
        ? {
            createdAt: {
              ...(query.from ? { gte: new Date(query.from) } : {}),
              ...(query.to ? { lte: new Date(query.to) } : {}),
            },
          }
        : {}),
    } as const;

    const [items, total] = await Promise.all([
      this.prisma.auditLog.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        skip,
        take: query.pageSize,
      }),
      this.prisma.auditLog.count({ where }),
    ]);

    const actorIds = [...new Set(items.map((item) => item.actorId).filter((id): id is string => Boolean(id)))];
    const actors = actorIds.length
      ? await this.prisma.user.findMany({
          where: { id: { in: actorIds }, organizationId },
          select: { id: true, firstName: true, lastName: true, email: true },
        })
      : [];
    const actorById = new Map(actors.map((actor) => [actor.id, actor]));

    return {
      items: items.map((item) => ({ ...item, actor: item.actorId ? actorById.get(item.actorId) ?? null : null })),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  /** Stage 27.19: the records that match the filters, up to `exportLimit`, for a file the administrator saves. */
  async export(organizationId: string, query: AuditLogQuery) {
    const items: Awaited<ReturnType<AuditLogService['list']>>['items'] = [];
    for (let page = 1; items.length < exportLimit; page += 1) {
      const chunk = await this.list(organizationId, { ...query, page, pageSize: 100 });
      items.push(...chunk.items);
      if (page * 100 >= chunk.total || chunk.items.length === 0) break;
    }
    return { items: items.slice(0, exportLimit) };
  }

  /** Distinct actions/target types seen recently, to populate filter dropdowns. */
  async listFilterOptions(organizationId: string) {
    const [actions, targetTypes] = await Promise.all([
      this.prisma.auditLog.findMany({
        where: { organizationId },
        distinct: ['action'],
        select: { action: true },
        orderBy: { action: 'asc' },
        take: REVIEW_LIMIT,
      }),
      this.prisma.auditLog.findMany({
        where: { organizationId },
        distinct: ['targetType'],
        select: { targetType: true },
        orderBy: { targetType: 'asc' },
        take: REVIEW_LIMIT,
      }),
    ]);
    // Stage 27.19: who made the changes, for the "all employees" filter.
    const actorRows = await this.prisma.auditLog.findMany({
      where: { organizationId, actorId: { not: null } },
      distinct: ['actorId'],
      select: { actorId: true },
      orderBy: { actorId: 'asc' },
      take: REVIEW_LIMIT,
    });
    const actorIds = actorRows.map((row) => row.actorId).filter((id): id is string => Boolean(id));
    const actorUsers = actorIds.length
      ? await this.prisma.user.findMany({ where: { id: { in: actorIds }, organizationId }, select: { id: true, firstName: true, lastName: true, email: true }, orderBy: [{ lastName: 'asc' }, { firstName: 'asc' }] })
      : [];
    return {
      actions: actions.map((a) => a.action),
      targetTypes: targetTypes.map((t) => t.targetType),
      actors: actorUsers.map((user) => ({ id: user.id, name: `${user.lastName} ${user.firstName}`.trim() || user.email })),
    };
  }
}
