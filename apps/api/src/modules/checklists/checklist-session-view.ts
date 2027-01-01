import { effectiveFeedbackLayout, type FeedbackAnswerSetSnapshot } from './checklist-feedback-layout.js';
import type { ChecklistSession, ChecklistSessionEventType, ChecklistSessionStatus, Prisma } from '@prisma/client';
import type { ContextField } from './checklists.schemas.js';

export const sessionProjectionInclude = {
  instance: {
    select: {
      id: true,
      checklistId: true,
      userId: true,
      status: true,
      percentage: true,
      totalScore: true,
      maxScore: true,
      passed: true,
      scored: true,
      templateSnapshot: true,
      checklist: { select: { id: true, title: true, showPointsToLearner: true } },
      user: { select: { id: true, firstName: true, lastName: true, email: true } },
    },
  },
  observer: { select: { id: true, firstName: true, lastName: true, email: true } },
} as const;

export type SessionWithProjection = Prisma.ChecklistSessionGetPayload<{ include: typeof sessionProjectionInclude }>;

export type ChecklistSessionAction = 'start' | 'pause' | 'resume' | 'complete' | 'cancel';

export type Transition = {
  from: readonly ChecklistSessionStatus[];
  to: ChecklistSessionStatus;
  event: ChecklistSessionEventType;
};

// Lifecycle per docs/architecture/adr/ADR_CHECKLIST_SESSION_OVERLAY.md:
// scheduled -> in_progress -> paused -> in_progress -> completed, plus scheduled -> cancelled.
export const TRANSITIONS: Record<ChecklistSessionAction, Transition> = {
  start: { from: ['scheduled'], to: 'in_progress', event: 'started' },
  pause: { from: ['in_progress'], to: 'paused', event: 'paused' },
  resume: { from: ['paused'], to: 'in_progress', event: 'resumed' },
  complete: { from: ['in_progress'], to: 'completed', event: 'completed' },
  cancel: { from: ['scheduled'], to: 'cancelled', event: 'cancelled' },
};

export const STALE_WRITE_MESSAGE = 'Checklist session was modified by someone else — reload and try again';

export function parseContextFields(value: Prisma.JsonValue | null): ContextField[] {
  if (!Array.isArray(value)) return [];
  return value.filter((field): field is ContextField => {
    if (!field || typeof field !== 'object' || Array.isArray(field)) return false;
    const candidate = field as Record<string, unknown>;
    return typeof candidate.id === 'string' && typeof candidate.label === 'string' &&
      (candidate.type === 'text' || candidate.type === 'textarea' || candidate.type === 'date') &&
      typeof candidate.required === 'boolean' && typeof candidate.order === 'number';
  });
}

export function parseContextValues(value: Prisma.JsonValue | null): Record<string, string> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).filter((entry): entry is [string, string] => typeof entry[1] === 'string'));
}

export function contextFieldsFromSessionStart(session: {
  instance?: { templateSnapshot: Prisma.JsonValue | null; checklist: { contextFields: Prisma.JsonValue | null } };
}): ContextField[] {
  const snapshot = session.instance?.templateSnapshot;
  if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot)) {
    const checklist = (snapshot as Record<string, unknown>).checklist;
    if (checklist && typeof checklist === 'object' && !Array.isArray(checklist)) {
      return parseContextFields((checklist as Record<string, Prisma.JsonValue>).contextFields ?? null);
    }
  }
  return parseContextFields(session.instance?.checklist.contextFields ?? null);
}

export function isIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type ChecklistSessionView = ChecklistSession & { overdue: boolean };

/** PR 416: the frozen sheet has the mode "Without points" -- lists say "Completed" instead of "Not scored". */
export function snapshotWithoutPoints(snapshot: Prisma.JsonValue | null | undefined): boolean {
  if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot)) return false;
  const checklist = (snapshot as Record<string, unknown>).checklist;
  return !!checklist && typeof checklist === 'object' && !Array.isArray(checklist) && (checklist as Record<string, unknown>).scoringMode === 'none';
}

export function present(session: ChecklistSession): ChecklistSessionView {
  return {
    ...session,
    // A session is overdue once its scheduled time has passed without ever starting.
    overdue: session.status === 'scheduled' && session.scheduledAt !== null && session.scheduledAt < new Date(),
  };
}

/**
 * Admin API result projection (PR 292): the session list/detail views need learner/observer/
 * checklist identity and the underlying ChecklistInstance's result, not just the bare session
 * row -- joined here rather than duplicated onto ChecklistSession, since ChecklistInstance stays
 * the single source of truth for the submission's score (ADR_CHECKLIST_SESSION_OVERLAY.md).
 */
export function presentProjected(session: SessionWithProjection) {
  const { instance, observer, ...rest } = session;
  const frozen = (instance.templateSnapshot as { checklist?: { showPointsToLearner?: boolean } } | null)?.checklist;
  const showPointsToLearner = frozen ? frozen.showPointsToLearner === true : instance.checklist.showPointsToLearner === true;
  return {
    ...present(rest as ChecklistSession),
    checklist: { ...instance.checklist, showPointsToLearner },
    // PR 405: the feedback section as frozen with the instance (null = switched off for this sheet).
    feedback: sessionFeedbackConfig(instance.templateSnapshot),
    learner: instance.user,
    observer,
    result: {
      instanceStatus: instance.status,
      ...(showPointsToLearner && instance.status === 'completed' ? { totalScore: instance.totalScore, maxScore: instance.maxScore } : {}),
      percentage: instance.percentage,
      passed: instance.passed,
      scored: instance.scored,
      withoutPoints: snapshotWithoutPoints(instance.templateSnapshot),
      visible: true,
    },
  };
}

export type ChecklistSessionViewerContext = {
  isLearnerOnly: boolean;
  observerId?: string;
  feedbackVisibility: 'after_completion' | 'live';
  /** PR 397: sheets that override the organization's feedback visibility, by checklist id. */
  feedbackVisibilityBySheet?: ReadonlyMap<string, 'after_completion' | 'live'>;
};

/** Employee results are hidden until completion (PR 426), independently of live feedback.
 * Staff/assigned observers keep their authorized result. The feedback policy only controls
 * the separate feedback/context projection; raw scores never need to be changed in storage.
 */
export function applyFeedbackVisibility<
  T extends {
    observerId?: string;
    checklist?: { id: string };
    result: { instanceStatus: string; percentage: number | null; passed: boolean | null; scored: boolean | null; visible: boolean };
    strengths: string | null;
    developmentAreas: string | null;
    nextSteps: string | null;
    feedbackAnswers: Prisma.JsonValue | null;
    contextValues: Prisma.JsonValue | null;
  },
>(session: T, viewer: ChecklistSessionViewerContext): T & { feedbackVisible?: boolean } {
  const isObserver = viewer.observerId !== undefined && session.observerId === viewer.observerId;
  const visibility = (session.checklist && viewer.feedbackVisibilityBySheet?.get(session.checklist.id)) ?? viewer.feedbackVisibility;
  if (isObserver || !viewer.isLearnerOnly) return session;
  const source = { ...session, feedbackVisible: visibility === 'live' || session.result.instanceStatus === 'completed' };
  const result = session.result.instanceStatus === 'completed' ? source : {
    ...source, result: { ...session.result, percentage: null, passed: null, scored: null, visible: false },
  };
  if (visibility === 'live' || session.result.instanceStatus === 'completed') return result;
  return { ...result, strengths: null, developmentAreas: null, nextSteps: null, feedbackAnswers: null, contextValues: null };
}

/**
 * PR 368 / 405: the feedback section a session shows, read from the frozen instance snapshot only.
 * A snapshot made before PR 405 (or none at all) reads as the classic three text fields, required
 * (strengths and development areas) only when the sheet said so.
 */
export function sessionFeedbackConfig(snapshot: unknown) {
  const checklist = (snapshot as { checklist?: Record<string, unknown> } | null)?.checklist;
  const layout = effectiveFeedbackLayout(checklist ?? {});
  const answerSets = (checklist?.feedbackAnswerSets ?? {}) as Record<string, FeedbackAnswerSetSnapshot>;
  return layout ? { layout, answerSets } : null;
}
