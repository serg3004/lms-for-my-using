import { readFeedbackAnswers } from './checklist-feedback-layout.js';
import { buildCriteriaAndGroups, rangeColor, voiceStat } from './checklist-session-report-scores.js';
import type { SessionReportInput } from './checklist-session-report.types.js';

export { aggregateReportScores } from './checklist-session-report-scores.js';
export type { ReportLocationCapture, ReportPerson, ReportVoiceNote, ReportVoiceStat, SessionReportInput } from './checklist-session-report.types.js';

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

function headerOf({ session, instance, learner, observer }: SessionReportInput) {
  const plannedEnd = session.scheduledAt && session.durationMinutes
    ? new Date(session.scheduledAt.getTime() + session.durationMinutes * 60_000) : null;
  return {
    status: session.status,
    timezone: session.timezone,
    scheduledStart: session.scheduledAt,
    scheduledEnd: plannedEnd,
    startedAt: session.startedAt,
    completedAt: instance.completedAt,
    learner,
    observer,
  };
}

/** What every viewer gets, whether or not the result is open to them. */
function baseOf(input: SessionReportInput) {
  const { breakdown } = input;
  const checklist = { id: input.checklistId, title: breakdown.checklist.title, ...(input.visible ? { showNumbering: breakdown.checklist.showNumbering ?? true } : {}) };
  return { pointsVisible: input.pointsVisible ?? true, sessionId: input.session.id, instanceId: input.instance.id, checklist, header: headerOf(input) };
}

function summaryOf(input: SessionReportInput, criteria: ReadonlyArray<{ state: string }>) {
  const { instance, breakdown } = input;
  const percentage = instance.scored ? instance.percentage : null;
  return {
    scored: instance.scored === true,
    scoringMode: breakdown.checklist.scoringMode,
    percentage,
    totalScore: instance.totalScore,
    maxScore: instance.maxScore,
    criteriaCount: criteria.length,
    answeredCount: criteria.filter((criterion) => criterion.state === 'answered').length,
    skippedCount: criteria.filter((criterion) => criterion.state === 'skipped').length,
    passed: breakdown.checklist.scoringMode === 'none' ? null : instance.passed,
    passThreshold: breakdown.checklist.passThreshold,
    formula: input.formula,
    color: rangeColor(percentage, input.settings),
  };
}

function feedbackOf(input: SessionReportInput) {
  const { session } = input;
  const enabled = input.breakdown.checklist.feedbackEnabled;
  const summaryNotes = (input.voiceNotes ?? []).filter((note) => note.place === 'summary');
  const recorded = (field: string) => voiceStat(summaryNotes.filter((note) => note.field === field));
  return {
    feedback: enabled ? { strengths: session.strengths, developmentAreas: session.developmentAreas, comment: session.nextSteps } : null,
    // PR 512: recordings of the three closing texts, by field.
    feedbackVoice: enabled ? { strengths: recorded('strengths'), developmentAreas: recorded('developmentAreas'), nextSteps: recorded('nextSteps') } : null,
    // PR 405: layout + answers by field id; the legacy `feedback` above stays for older readers.
    feedbackForm: enabled && input.feedbackConfig
      ? { layout: input.feedbackConfig.layout, answerSets: input.feedbackConfig.answerSets, answers: readFeedbackAnswers(session) }
      : null,
  };
}

/**
 * PR 370: the one data set behind the detailed session report. The screen (PR 371), the PDF
 * (PR 372) and the summary XLSX (PR 373) all render this object and never calculate a score,
 * a percentage or a colour themselves. Pure: everything it needs is passed in.
 */
export function buildSessionReport(input: SessionReportInput) {
  const { session, breakdown } = input;
  const base = baseOf(input);

  if (!input.visible) {
    return {
      ...base, visible: false as const, generalInfo: [], summary: null, groups: [], criteria: [], feedback: null, feedbackVoice: null,
      location: { policy: session.locationCapturePolicy, captures: [] },
    };
  }

  const { criteria, groups } = buildCriteriaAndGroups(input);
  return {
    ...base,
    visible: true as const,
    checklist: { ...base.checklist, ...(breakdown.checklist.description ? { description: breakdown.checklist.description } : {}) },
    generalInfo: contextEntries(session),
    summary: summaryOf(input, criteria),
    groups,
    criteria, signature: input.signature ?? null,
    ...feedbackOf(input),
    location: { policy: session.locationCapturePolicy, captures: input.locationCaptures },
  };
}

export type ChecklistSessionReport = ReturnType<typeof buildSessionReport>;
