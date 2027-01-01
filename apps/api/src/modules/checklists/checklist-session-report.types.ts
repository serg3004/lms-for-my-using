import type { Prisma } from '@prisma/client';

import type { ResultColors } from './checklist-colors.js';
import type { FeedbackAnswerSetSnapshot, FeedbackLayout } from './checklist-feedback-layout.js';
import type { ReportSignature } from './checklist-signature.js';
import type { ChecklistsService } from './checklists.service.js';

// What `buildSessionReport` is given.

export type Breakdown = Awaited<ReturnType<ChecklistsService['getScoreBreakdown']>>;

export type ReportPerson = {
  id: string; firstName: string; lastName: string; email: string;
  department: { id: string; name: string } | null;
};

export type ReportLocationCapture = {
  capturePoint: string; status: string; capturedAt: Date;
  latitude?: number | null; longitude?: number | null; accuracyMeters?: number | null;
};

export type SessionReportInput = {
  session: {
    id: string; instanceId: string; status: string; scheduledAt: Date | null; durationMinutes: number | null;
    startedAt: Date | null; timezone: string; locationCapturePolicy: string;
    strengths: string | null; developmentAreas: string | null; nextSteps: string | null;
    feedbackAnswers?: Prisma.JsonValue | null;
    contextFieldsSnapshot: Prisma.JsonValue | null; contextValues: Prisma.JsonValue | null;
  };
  instance: {
    id: string; status: string; totalScore: number; maxScore: number; percentage: number | null;
    passed: boolean | null; scored: boolean | null; completedAt: Date | null;
  };
  checklistId: string;
  learner: ReportPerson;
  observer: ReportPerson;
  breakdown: Breakdown;
  formula: 'snapshot' | 'criteria';
  settings: { highPerformanceThreshold: number; lowThreshold: number | null; resultColors: ResultColors };
  /** False when the viewer is the learner and the feedback policy still hides the result (see applyFeedbackVisibility). */
  visible: boolean;
  /** Learner wire/PDF/summary projection; staff retain points. */
  pointsVisible?: boolean;
  locationCaptures: ReportLocationCapture[];
  /** PR 405: the feedback section frozen with the instance; null/absent = switched off. */
  feedbackConfig?: { layout: FeedbackLayout; answerSets: Record<string, FeedbackAnswerSetSnapshot> } | null;
  /** PR 512: the voice recordings of the check; the report shows how many there are and how long, the player fetches the audio itself. */
  voiceNotes?: ReportVoiceNote[];
  /** Plan 28.11 (9): the signature of the checked person. */
  signature?: ReportSignature | null;
};

/** PR 512: one voice recording as the report needs it (no storage fields, only the length). */
export type ReportVoiceNote = { itemId: string | null; place: string; field: string | null; durationMs: number };
export type ReportVoiceStat = { count: number; seconds: number };
