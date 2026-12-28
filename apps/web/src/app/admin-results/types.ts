import type { LongreadCompletion } from '@lms/shared/longread-progress';

import type { CertificateSummary } from '../../shared/api/types.js';

export type Course = { id: string; organizationId: string; title: string; color?: string | null; coverIcon?: string | null; coverUpdatedAt?: string | null; status?: string };
export type User = { id: string; email: string; name?: string | null; firstName?: string; lastName?: string };
export type Assessment = { id: string; courseId: string; title: string; passingScore: number; status: string };
export type Progress = { fieldLabel?: string; lesson?: { id: string; title: string } | null; longread?: LongreadCompletion; id: string; courseId: string; userId: string; status: string; score: number | null; completedAt: string | null };
export type AssessmentResult = { id: string; assessmentId: string; userId: string; score: number; maxScore: number; percentage: number; passed: boolean; startedAt?: string | null; completedAt: string | null; reportAvailable?: boolean };
export type Assignment = { id: string; userId: string | null; courseId: string; status: string; dueAt: string | null };
export type Certificate = CertificateSummary;

type ReportUser = { id: string; firstName: string; lastName: string; email: string };
type ReportProgress = Omit<Progress, 'courseId' | 'userId'> & { course: { id: string; title: string }; user: ReportUser };
export type OverdueAssignment = { fieldLabel?: string; id: string; dueAt: string; course: { id: string; title: string }; user: ReportUser | null; group: { id: string; name: string } | null };
/** The report of the organization; only the administrator and the manager may read it. */
export type ReportsSummary = { fieldColumn?: string; progress: ReportProgress[]; overdueAssignments: OverdueAssignment[] };

export type ResultsData = {
  fieldColumn?: string;
  /** The report by custom fields is open to this person (administrator or manager). */
  hasReport: boolean;
  courses: Course[];
  users: User[];
  assessments: Assessment[];
  attempts: AssessmentResult[];
  assignments: Assignment[];
  progressItems: Progress[];
  overdueAssignments: OverdueAssignment[];
  certificates: Certificate[];
};
