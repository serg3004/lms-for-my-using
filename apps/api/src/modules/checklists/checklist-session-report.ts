import { checklistNumbers } from '@lms/shared/checklist-numbering';
import type { Prisma } from '@prisma/client';

import {
  DEFAULT_LEVEL_COLORS, defaultLevelColor, highlightStyle, type HighlightStyle, type ResultColors,
} from './checklist-colors.js';
import { readFeedbackAnswers, type FeedbackAnswerSetSnapshot, type FeedbackLayout } from './checklist-feedback-layout.js';
import { performanceBand } from './checklist-performance-band.js';
import { numberLabel } from './checklist-number-answer.js';
import type { ReportSignature } from './checklist-signature.js';
import type { ChecklistsService } from './checklists.service.js';

type Breakdown = Awaited<ReturnType<ChecklistsService['getScoreBreakdown']>>;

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

function voiceStat(notes: ReportVoiceNote[]): ReportVoiceStat | null {
  if (notes.length === 0) return null;
  return { count: notes.length, seconds: Math.max(1, Math.round(notes.reduce((sum, note) => sum + note.durationMs, 0) / 1000)) };
}

const round2 = (value: number) => Math.round(value * 100) / 100;
const percentOf = (earned: number, max: number) => (max > 0 ? Math.round((earned / max) * 100) : null);

/** Shared server-side aggregation for report groups and multi-observation exports. */
export function aggregateReportScores(values: ReadonlyArray<{ score: number; maxScore: number; percentage?: number | null } | null>) {
  const score = round2(values.reduce((sum, value) => sum + (value?.score ?? 0), 0));
  const maxScore = round2(values.reduce((sum, value) => sum + (value?.maxScore ?? 0), 0));
  const present = values.filter((value) => value !== null);
  const percentage = present.length === 1 && present[0]!.percentage !== undefined ? present[0]!.percentage : percentOf(score, maxScore);
  return { score, maxScore, percentage };
}

function rangeColor(percentage: number | null, settings: SessionReportInput['settings']): HighlightStyle | null {
  if (percentage === null) return null;
  const band = performanceBand(percentage, { high: settings.highPerformanceThreshold, low: settings.lowThreshold });
  return highlightStyle(settings.resultColors[band]);
}

function contextEntries(session: SessionReportInput['session']) {
  const fields = Array.isArray(session.contextFieldsSnapshot) ? session.contextFieldsSnapshot : [];
  const values = session.contextValues && typeof session.contextValues === 'object' && !Array.isArray(session.contextValues)
    ? (session.contextValues as Record<string, unknown>) : {};
  return fields
    .filter((field): field is { id: string; label: string; type: string; order: number } =>
      !!field && typeof field === 'object' && !Array.isArray(field) && typeof (field as { id?: unknown }).id === 'string')
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    .map((field) => ({ id: field.id, label: field.label, type: field.type, value: typeof values[field.id] === 'string' ? (values[field.id] as string) : null }));
}

/**
 * PR 370: the one data set behind the detailed session report. The screen (PR 371), the PDF
 * (PR 372) and the summary XLSX (PR 373) all render this object and never calculate a score,
 * a percentage or a colour themselves. Pure: everything it needs is passed in.
 */
export function buildSessionReport(input: SessionReportInput) {
  const { session, instance, breakdown, settings } = input;
  const plannedEnd = session.scheduledAt && session.durationMinutes
    ? new Date(session.scheduledAt.getTime() + session.durationMinutes * 60_000) : null;

  const header = {
    status: session.status,
    timezone: session.timezone,
    scheduledStart: session.scheduledAt,
    scheduledEnd: plannedEnd,
    startedAt: session.startedAt,
    completedAt: instance.completedAt,
    learner: input.learner,
    observer: input.observer,
  };
  const base = { pointsVisible: input.pointsVisible ?? true, sessionId: session.id, instanceId: instance.id, checklist: { id: input.checklistId, title: breakdown.checklist.title, ...(input.visible ? { showNumbering: breakdown.checklist.showNumbering ?? true } : {}) }, header };

  if (!input.visible) {
    return {
      ...base, visible: false as const, generalInfo: [], summary: null, groups: [], criteria: [], feedback: null, feedbackVoice: null,
      location: { policy: session.locationCapturePolicy, captures: [] },
    };
  }

  // Group numbers follow the sheet order and skip groups without criteria; ungrouped criteria are numbered on their own.
  const groupById = new Map(breakdown.checklist.itemGroups.map((group) => [group.id, group]));
  const { groupNumbers, itemNumbers } = checklistNumbers(breakdown.rows.map(({ item }) => item), breakdown.checklist.itemGroups);
  const groupTotals = new Map<string | null, { earned: number; max: number; count: number }>();

  // PR 416: a sheet without points reports answers only -- no score, maximum, percentage or verdict anywhere.
  const withoutPoints = breakdown.checklist.scoringMode === 'none';

  const voiceNotes = input.voiceNotes ?? [];
  const criteria = breakdown.rows.map(({ item, result, state, earned, max }) => {
    const groupId = item.groupId && groupById.has(item.groupId) ? item.groupId : null;
    const number = breakdown.checklist.showNumbering === false ? '' : itemNumbers.get(item.id)!;

    const totals = groupTotals.get(groupId) ?? { earned: 0, max: 0, count: 0 };
    groupTotals.set(groupId, { earned: totals.earned + earned, max: totals.max + max, count: totals.count + 1 });

    const level = item.scale?.levels.find((candidate) => candidate.value === result?.scaleLevel)
      ?? (!item.scale && breakdown.checklist.scoringMode === 'scale'
        ? breakdown.checklist.scaleLevels?.find((candidate) => candidate.level === result?.scaleLevel) : undefined);
    const scaleMax = item.scale ? Math.max(0, ...item.scale.levels.map((candidate) => candidate.score)) : 0;
    let color: string | null = null;
    if (state === 'answered') {
      if (level && 'color' in level && level.color) color = level.color;
      else if (level && 'score' in level) color = defaultLevelColor(level.score, scaleMax);
      else color = max > 0 && earned >= max ? DEFAULT_LEVEL_COLORS.full : earned <= 0 ? DEFAULT_LEVEL_COLORS.zero : DEFAULT_LEVEL_COLORS.partial;
    }

    return {
      id: item.id,
      number,
      groupId,
      text: item.text,
      ...(item.descriptionEnabled && item.description ? { description: item.description } : {}),
      ...(level && 'description' in level && typeof level.description === 'string' && level.description ? { levelDescription: level.description } : {}),
      state,
      score: state === 'skipped' || withoutPoints ? null : round2(earned),
      maxScore: state === 'skipped' || withoutPoints ? null : round2(max),
      levelLabel: level ? level.label : numberLabel(item, result?.numberValue),
      comment: result?.comment ?? null,
      voice: (() => {
        const own = voiceNotes.filter((note) => note.itemId === item.id);
        const answer = voiceStat(own.filter((note) => note.place === 'answer'));
        const reviewer = voiceStat(own.filter((note) => note.place === 'reviewer_comment'));
        return answer || reviewer ? { answer, reviewer } : null;
      })(),
      photo: result?.photoObjectKey ? { fileName: result.photoFileName ?? null } : null,
      reviewStatus: result?.reviewStatus ?? null,
      color: color ? highlightStyle(color) : null,
    };
  });

  const groups = [...groupTotals.entries()]
    .filter(([groupId]) => groupId !== null)
    .map(([groupId, totals]) => {
      const percentage = withoutPoints ? null : percentOf(totals.earned, totals.max);
      return {
        id: groupId, number: breakdown.checklist.showNumbering === false ? '' : groupNumbers.get(groupId as string)!, title: groupById.get(groupId as string)!.title,
        score: round2(totals.earned), maxScore: round2(totals.max), percentage, criteriaCount: totals.count,
        color: rangeColor(percentage, settings),
      };
    });

  const percentage = instance.scored ? instance.percentage : null;
  const summary = {
    scored: instance.scored === true,
    scoringMode: breakdown.checklist.scoringMode,
    percentage,
    totalScore: instance.totalScore,
    maxScore: instance.maxScore,
    criteriaCount: criteria.length,
    answeredCount: criteria.filter((criterion) => criterion.state === 'answered').length,
    skippedCount: criteria.filter((criterion) => criterion.state === 'skipped').length,
    passed: withoutPoints ? null : instance.passed,
    passThreshold: breakdown.checklist.passThreshold,
    formula: input.formula,
    color: rangeColor(percentage, settings),
  };

  return {
    ...base,
    visible: true as const,
    checklist: { ...base.checklist, ...(breakdown.checklist.description ? { description: breakdown.checklist.description } : {}) },
    generalInfo: contextEntries(session),
    summary,
    groups,
    criteria, signature: input.signature ?? null,
    feedback: breakdown.checklist.feedbackEnabled
      ? { strengths: session.strengths, developmentAreas: session.developmentAreas, comment: session.nextSteps }
      : null,
    // PR 512: recordings of the three closing texts, by field.
    feedbackVoice: breakdown.checklist.feedbackEnabled
      ? {
        strengths: voiceStat(voiceNotes.filter((note) => note.place === 'summary' && note.field === 'strengths')),
        developmentAreas: voiceStat(voiceNotes.filter((note) => note.place === 'summary' && note.field === 'developmentAreas')),
        nextSteps: voiceStat(voiceNotes.filter((note) => note.place === 'summary' && note.field === 'nextSteps')),
      }
      : null,
    // PR 405: layout + answers by field id; the legacy `feedback` above stays for older readers.
    feedbackForm: breakdown.checklist.feedbackEnabled && input.feedbackConfig
      ? { layout: input.feedbackConfig.layout, answerSets: input.feedbackConfig.answerSets, answers: readFeedbackAnswers(session) }
      : null,
    location: { policy: session.locationCapturePolicy, captures: input.locationCaptures },
  };
}

export type ChecklistSessionReport = ReturnType<typeof buildSessionReport>;
