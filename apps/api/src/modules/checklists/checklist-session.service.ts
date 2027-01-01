import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { ChecklistsService } from './checklists.service.js';
import { ChecklistSessionReplays } from './checklist-session-replays.js';
import { ChecklistSessionOpening } from './checklist-session-opening.js';
import { ChecklistSessionImporting } from './checklist-session-importing.js';
import { ChecklistSessionListing } from './checklist-session-listing.js';
import { ChecklistSessionReports } from './checklist-session-reports.js';
import { ChecklistSessionChanges } from './checklist-session-changes.js';
import { ChecklistSessionConduct } from './checklist-session-conduct.js';
import { ChecklistSessionBulk } from './checklist-session-bulk.js';
import { ChecklistSessionLocation } from './checklist-session-location.js';
import { ChecklistSessionRecalculation } from './checklist-session-recalculation.js';

export { type ChecklistSessionAction, type ChecklistSessionView, type ChecklistSessionViewerContext } from './checklist-session-view.js';

@Injectable()
export class ChecklistSessionService {
  constructor(
    prisma: PrismaService,
    checklistsService: ChecklistsService,
    auditLog: AuditLogService = new AuditLogService(prisma),
  ) {
    this.replays = new ChecklistSessionReplays();
    this.opening = new ChecklistSessionOpening(prisma, this.replays, auditLog, checklistsService);
    this.bulk = new ChecklistSessionBulk(prisma, this.opening, auditLog, checklistsService);
    this.importing = new ChecklistSessionImporting(prisma, this.opening, this.replays, checklistsService, auditLog);
    this.location = new ChecklistSessionLocation(prisma, this.opening, auditLog);
    this.reports = new ChecklistSessionReports(prisma, checklistsService, auditLog, this.location);
    this.listing = new ChecklistSessionListing(prisma, auditLog, this.reports);
    this.changes = new ChecklistSessionChanges(prisma, this.opening, auditLog);
    this.conduct = new ChecklistSessionConduct(prisma, this.replays, checklistsService);
    this.recalculation = new ChecklistSessionRecalculation(prisma, auditLog, this.replays, checklistsService);
  }


  private readonly replays: ChecklistSessionReplays;
  private readonly opening: ChecklistSessionOpening;
  private readonly bulk: ChecklistSessionBulk;
  private readonly importing: ChecklistSessionImporting;
  private readonly listing: ChecklistSessionListing;
  private readonly reports: ChecklistSessionReports;
  private readonly changes: ChecklistSessionChanges;
  private readonly conduct: ChecklistSessionConduct;
  private readonly location: ChecklistSessionLocation;
  private readonly recalculation: ChecklistSessionRecalculation;

  // ---- A repeated request gets the answer of the first one (idempotency keys). ----

  // ---- Appointing checks: one or many. ----
  create(...args: Parameters<ChecklistSessionOpening['create']>) { return this.opening.create(...args); }
  bulkCreate(...args: Parameters<ChecklistSessionBulk['bulkCreate']>) { return this.bulk.bulkCreate(...args); }

  // ---- Checks appointed from a file or repeated from an earlier one. ----
  previewImport(...args: Parameters<ChecklistSessionImporting['previewImport']>) { return this.importing.previewImport(...args); }
  importSessions(...args: Parameters<ChecklistSessionImporting['importSessions']>) { return this.importing.importSessions(...args); }
  repeatSession(...args: Parameters<ChecklistSessionImporting['repeatSession']>) { return this.importing.repeatSession(...args); }

  // ---- Lists of checks and their exports. ----
  listParticipants(...args: Parameters<ChecklistSessionListing['listParticipants']>) { return this.listing.listParticipants(...args); }
  list(...args: Parameters<ChecklistSessionListing['list']>) { return this.listing.list(...args); }
  exportCsv(...args: Parameters<ChecklistSessionListing['exportCsv']>) { return this.listing.exportCsv(...args); }
  exportSummary(...args: Parameters<ChecklistSessionListing['exportSummary']>) { return this.listing.exportSummary(...args); }

  // ---- One check: its report and its history. ----
  get(...args: Parameters<ChecklistSessionReports['get']>) { return this.reports.get(...args); }
  getReport(...args: Parameters<ChecklistSessionReports['getReport']>) { return this.reports.getReport(...args); }
  getReportPdf(...args: Parameters<ChecklistSessionReports['getReportPdf']>) { return this.reports.getReportPdf(...args); }
  listEvents(...args: Parameters<ChecklistSessionReports['listEvents']>) { return this.reports.listEvents(...args); }
  listLocationCaptures(...args: Parameters<ChecklistSessionLocation['listLocationCaptures']>) { return this.location.listLocationCaptures(...args); }
  listScoreRevisions(...args: Parameters<ChecklistSessionReports['listScoreRevisions']>) { return this.reports.listScoreRevisions(...args); }

  // ---- Changing, removing and writing about an appointed check. ----
  update(...args: Parameters<ChecklistSessionChanges['update']>) { return this.changes.update(...args); }
  deleteSession(...args: Parameters<ChecklistSessionChanges['deleteSession']>) { return this.changes.deleteSession(...args); }
  sendMessageToParticipant(...args: Parameters<ChecklistSessionChanges['sendMessageToParticipant']>) { return this.changes.sendMessageToParticipant(...args); }
  markObserverUnavailable(...args: Parameters<ChecklistSessionChanges['markObserverUnavailable']>) { return this.changes.markObserverUnavailable(...args); }

  // ---- Running a check: start, pause, finish and what is filled in along the way. ----
  transition(...args: Parameters<ChecklistSessionConduct['transition']>) { return this.conduct.transition(...args); }
  submitFeedback(...args: Parameters<ChecklistSessionConduct['submitFeedback']>) { return this.conduct.submitFeedback(...args); }
  submitContext(...args: Parameters<ChecklistSessionConduct['submitContext']>) { return this.conduct.submitContext(...args); }

  // ---- The place of a check and a recount of its score. ----
  captureLocation(...args: Parameters<ChecklistSessionLocation['captureLocation']>) { return this.location.captureLocation(...args); }
  recalculateScore(...args: Parameters<ChecklistSessionRecalculation['recalculateScore']>) { return this.recalculation.recalculateScore(...args); }
}
