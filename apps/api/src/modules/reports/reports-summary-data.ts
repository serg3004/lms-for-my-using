import { publicLongreadProgress } from '@lms/shared/longread-progress';

import { certificateSubjects, withSubject } from '../../common/longread-certificate.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { analyticsFieldPresentation } from '../user-fields/public.js';
import type { SummaryWheres } from './reports-summary-scope.js';

// Recent-activity lists are bounded to a top-N, not paginated: summary counts (below)
// are computed database-side over the full dataset so stat cards stay correct even
// when a tenant has more rows than this limit.
const REPORTS_LIST_LIMIT = 100;

const userSelect = { select: { id: true, firstName: true, lastName: true, email: true } } as const;
const titleSelect = { select: { id: true, title: true } } as const;

type Presentation = Awaited<ReturnType<typeof analyticsFieldPresentation>> | undefined;

function summaryLists(prisma: PrismaService, wheres: SummaryWheres) {
  return Promise.all([
    prisma.progress.findMany({
      where: wheres.progress,
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      take: REPORTS_LIST_LIMIT,
      select: { longreadReadingState: true, lesson: titleSelect, id: true, status: true, score: true, completedAt: true, course: titleSelect, user: userSelect },
    }),
    prisma.certificate.findMany({
      where: wheres.certificate,
      orderBy: [{ issuedAt: 'desc' }, { id: 'asc' }],
      take: REPORTS_LIST_LIMIT,
      select: { id: true, status: true, issuedAt: true, validUntil: true, ...certificateSubjects, user: userSelect },
    }),
    prisma.assignment.findMany({
      where: wheres.overdue,
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: REPORTS_LIST_LIMIT,
      select: { id: true, dueAt: true, course: titleSelect, user: userSelect, group: { select: { id: true, name: true } } },
    }),
  ]);
}

async function summaryCounts(prisma: PrismaService, wheres: SummaryWheres) {
  const [progressTotal, progressCompletedTotal, progressAvgScore, certificatesIssuedTotal, overdueTotal] = await Promise.all([
    prisma.progress.count({ where: wheres.progress }),
    prisma.progress.count({ where: { ...wheres.progress, status: 'completed' } }),
    prisma.progress.aggregate({ where: wheres.progress, _avg: { score: true } }),
    prisma.certificate.count({ where: { ...wheres.certificate, status: 'issued' } }),
    prisma.assignment.count({ where: wheres.overdue }),
  ]);
  return { progressTotal, progressCompletedTotal, progressAvgScore: progressAvgScore._avg.score, certificatesIssuedTotal, overdueTotal };
}

/** The three recent lists and the counts over everything; the chosen user field is added to every row. */
export async function readSummary(prisma: PrismaService, wheres: SummaryWheres, presentation: Presentation) {
  const [[progress, certificates, overdueAssignments], counts] = await Promise.all([summaryLists(prisma, wheres), summaryCounts(prisma, wheres)]);

  const values = presentation
    ? await presentation.values([...new Set([...progress, ...certificates, ...overdueAssignments].flatMap((row) => row.user ? [row.user.id] : []))])
    : undefined;
  const withField = <Row extends { user: { id: string } | null }>(rows: Row[]) => {
    if (!values) return rows;
    return rows.map((row) => ({ ...row, fieldLabel: row.user ? values.get(row.user.id)?.label ?? '' : '' }));
  };
  return {
    ...(presentation ? { fieldColumn: presentation.label } : {}),
    progress: withField(progress.map(publicLongreadProgress)),
    certificates: withField(certificates.map(withSubject)),
    overdueAssignments: withField(overdueAssignments),
    counts,
  };
}
