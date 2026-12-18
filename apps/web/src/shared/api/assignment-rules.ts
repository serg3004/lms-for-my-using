import { apiRequest } from '../apiClient.js';

export type RuleTrigger = 'join' | 'move' | 'any';
export type RuleRole = 'learner' | 'instructor' | 'mentor' | 'manager' | 'admin';

export type AssignmentRule = {
  id: string;
  name: string;
  trigger: RuleTrigger;
  departmentId: string | null;
  departmentName: string | null;
  positionId: string | null;
  positionTitle: string | null;
  role: RuleRole | null;
  dueDays: number;
  unassign: boolean;
  enabled: boolean;
  courses: { id: string; title: string }[];
  reached: number;
};

export type AssignmentRuleRun = { id: string; trigger: 'manual' | 'join' | 'move'; userId: string | null; assigned: number; removed: number; createdAt: string };

export type AssignmentRuleDraft = {
  name: string;
  trigger: RuleTrigger;
  departmentId: string | null;
  positionId: string | null;
  role: RuleRole | null;
  dueDays: number;
  unassign: boolean;
  enabled: boolean;
  courseIds: string[];
};

export function getAssignmentRules() {
  return apiRequest<{ rules: AssignmentRule[]; runs: AssignmentRuleRun[] }>('/assignment-rules');
}
export function saveAssignmentRule(id: string | undefined, draft: Partial<AssignmentRuleDraft>) {
  return apiRequest<AssignmentRule>(id ? `/assignment-rules/${encodeURIComponent(id)}` : '/assignment-rules', { method: id ? 'PATCH' : 'POST', body: JSON.stringify(draft) });
}
export function deleteAssignmentRule(id: string) {
  return apiRequest<{ id: string }>(`/assignment-rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
}
export function previewAssignmentRule(condition: { departmentId: string | null; positionId: string | null; role: RuleRole | null }) {
  return apiRequest<{ count: number }>('/assignment-rules/preview', { method: 'POST', body: JSON.stringify(condition) });
}
export function runAssignmentRules() {
  return apiRequest<{ assigned: number; removed: number; checked: number }>('/assignment-rules/run', { method: 'POST' });
}
