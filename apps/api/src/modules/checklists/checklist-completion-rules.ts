// Which state a check moves to after an answer, a review or the explicit "Finish".
import type { ChecklistInstanceStatus } from '@prisma/client';

export type StatusChange = { status: ChecklistInstanceStatus; submittedAt?: Date; completedAt?: Date };

export type StatusFacts = {
  status: ChecklistInstanceStatus;
  /**
   * PR 406б: a self-filled sheet (no observer session) is finished by the person pressing "Finish the check",
   * not by the last answer. A session is finished by its own completion, so it keeps the automatic rule.
   */
  holdForFinish: boolean;
  allRequirementsSatisfied: boolean;
  requiresReview: boolean;
  answeredCount: number;
  reviewableCount: number;
  allReviewed: boolean;
};

const started = (status: ChecklistInstanceStatus, answered: boolean): StatusChange => ({ status: status === 'assigned' && answered ? 'in_progress' : status });

export function nextInstanceStatus(facts: StatusFacts, now: Date): StatusChange {
  const { status } = facts;
  if (facts.holdForFinish) return started(status, facts.allRequirementsSatisfied || facts.answeredCount > 0);
  if (!facts.allRequirementsSatisfied) return started(status, true);
  const completed: StatusChange = { status: 'completed', completedAt: now };
  if (!facts.requiresReview || facts.reviewableCount === 0) return completed;
  if (status !== 'submitted' && status !== 'completed') return { status: 'submitted', submittedAt: now };
  return status === 'submitted' && facts.allReviewed ? completed : { status };
}
