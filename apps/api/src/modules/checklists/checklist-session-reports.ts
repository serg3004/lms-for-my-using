import { NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { buildSessionReport, type ReportPerson } from './checklist-session-report.js';
import { exportSessionReportPdf } from './checklist-session-report-pdf-export.js';
import { freezeReportSettings, loadEffectiveSettings, readFrozenReportSettings } from './checklist-settings-overrides.js';
import { reportSignature, SIGNATURE_SELECT } from './checklist-signature.js';
import { ChecklistsService } from './checklists.service.js';
import type { ChecklistSessionLocation } from './checklist-session-location.js';
import { sessionProjectionInclude, presentProjected, type ChecklistSessionViewerContext, applyFeedbackVisibility } from './checklist-session-view.js';

/** One check: its report and its history. */
export class ChecklistSessionReports {
  constructor(
    private readonly prisma: PrismaService,
    private readonly checklistsService: ChecklistsService,
    private readonly auditLog: AuditLogService,
    private readonly location: ChecklistSessionLocation,
  ) {}

  async get(sessionId: string, organizationId: string, scope: object, viewer: ChecklistSessionViewerContext) {
    const session = await this.prisma.checklistSession.findFirst({
      where: { id: sessionId, organizationId, deletedAt: null, ...scope },
      include: sessionProjectionInclude,
    });
    if (!session) throw new NotFoundException('Checklist session not found');
    return applyFeedbackVisibility(presentProjected(session), viewer);
  }

  /**
   * PR 370: the detailed session report as one server-built object (see `buildSessionReport`).
   * Access, tenant and the learner's feedback-visibility masking all come from `get()`, so the
   * report can never show more than the session detail does; a learner whose result is still
   * hidden gets the header only. Coordinates come from `listLocationCaptures`, which keeps its own
   * observer/admin rule and audit entry.
   */
  async getReport(
    ...args: [
      sessionId: string, organizationId: string, scope: object, viewer: ChecklistSessionViewerContext,
      actor: { id: string; isAdmin: boolean }, options?: { includeLocation?: boolean },
    ]
  ) {
    const [sessionId, organizationId, scope, viewer, actor, options = {}] = args;
    const masked = await this.get(sessionId, organizationId, scope, viewer);
    const [extra, effective, revision] = await this.loadReportParts(masked, organizationId);
    const formula = revision?.formula ?? 'snapshot';
    const withDepartment = (
      person: { id: string; firstName: string; lastName: string; email: string },
      memberships: Array<{ department: { id: string; name: string } }>,
    ): ReportPerson => ({ ...person, department: memberships[0]?.department ?? null });

    const [breakdown, captures, voiceNotes] = await Promise.all([
      this.checklistsService.getScoreBreakdown(masked.instanceId, organizationId, formula),
      masked.result.visible && options.includeLocation !== false ? this.location.listLocationCaptures(sessionId, organizationId, scope, actor.id, actor.isAdmin) : Promise.resolve([]),
      masked.result.visible
        ? this.prisma.checklistVoiceNote.findMany({ where: { instanceId: masked.instanceId, organizationId }, select: { itemId: true, place: true, field: true, durationMs: true } })
        : Promise.resolve([]),
    ]);

    return buildSessionReport({
      session: masked,
      instance: {
        id: masked.instanceId,
        status: masked.result.instanceStatus,
        totalScore: extra.instance.totalScore,
        maxScore: extra.instance.maxScore,
        percentage: masked.result.percentage,
        passed: masked.result.passed,
        scored: masked.result.scored,
        completedAt: extra.instance.completedAt,
      },
      checklistId: masked.checklist.id,
      learner: withDepartment(masked.learner, extra.instance.user.departmentMemberships),
      observer: withDepartment(masked.observer, extra.observer.departmentMemberships),
      breakdown,
      formula,
      // PR 397: a completed instance keeps the thresholds and colours it was completed with; an older or
      // unfinished one follows the sheet's current effective settings (sheet override over organization).
      settings: readFrozenReportSettings(extra.instance.reportSettings) ?? freezeReportSettings(effective),
      visible: masked.result.visible,
      pointsVisible: !viewer.isLearnerOnly || masked.observerId === actor.id || breakdown.checklist.showPointsToLearner === true,
      feedbackConfig: masked.feedback,
      voiceNotes, signature: reportSignature(extra.instance),
      locationCaptures: captures as Array<{ capturePoint: string; status: string; capturedAt: Date; latitude?: number | null; longitude?: number | null; accuracyMeters?: number | null }>,
    });
  }

  private loadReportParts(masked: { id: string; instanceId: string; checklist: { id: string } }, organizationId: string) {
    const primaryDepartment = {
      where: { organizationId, isPrimary: true, effectiveTo: null },
      select: { department: { select: { id: true, name: true } } },
      take: 1,
    } as const;
    return Promise.all([
      this.prisma.checklistSession.findFirstOrThrow({
        where: { id: masked.id, organizationId },
        select: {
          instance: {
            select: {
              totalScore: true, maxScore: true, completedAt: true, reportSettings: true, ...SIGNATURE_SELECT,
              user: { select: { departmentMemberships: primaryDepartment } },
            },
          },
          observer: { select: { departmentMemberships: primaryDepartment } },
        },
      }),
      loadEffectiveSettings(this.prisma, organizationId, masked.checklist.id),
      this.prisma.checklistScoreRevision.findFirst({
        where: { organizationId, instanceId: masked.instanceId },
        orderBy: { createdAt: 'desc' },
        select: { formula: true },
      }),
    ]);
  }

  /** PR 372: the PDF of `getReport` -- same access, masking and tenant rules, plus an audit entry per download. */
  async getReportPdf(
    sessionId: string,
    organizationId: string,
    scope: object,
    viewer: ChecklistSessionViewerContext,
    actor: { id: string; isAdmin: boolean; locale: string | null },
  ) {
    const report = await this.getReport(sessionId, organizationId, scope, viewer, actor);
    return exportSessionReportPdf(
      { prisma: this.prisma, auditLog: this.auditLog, readPhotoBytes: (key, max) => this.checklistsService.readPhotoBytes(key, max) },
      report, organizationId, actor,
    );
  }

  async listEvents(sessionId: string, organizationId: string, scope: object) {
    const exists = await this.prisma.checklistSession.findFirst({
      where: { id: sessionId, organizationId, deletedAt: null, ...scope },
      select: { id: true },
    });
    if (!exists) throw new NotFoundException('Checklist session not found');
    return this.prisma.checklistSessionEvent.findMany({
      where: { sessionId, organizationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  async listScoreRevisions(sessionId: string, organizationId: string, scope: object) {
    const session = await this.prisma.checklistSession.findFirst({
      where: { id: sessionId, organizationId, deletedAt: null, ...scope },
      select: { instanceId: true },
    });
    if (!session) throw new NotFoundException('Checklist session not found');
    return this.prisma.checklistScoreRevision.findMany({
      where: { instanceId: session.instanceId, organizationId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }
}
