import type { TFunction } from 'i18next';

import type { LessonWithCourseSummary } from '../../shared/api/types.js';
import { LineIcon, type LineIconName } from '../../shared/lineIcons.js';

export type TaskType = 'video' | 'text' | 'test' | 'checklist' | 'workplace_check' | 'photo' | 'practical' | 'longread';
export type TaskStatus = 'draft' | 'published' | 'archived';

export const TASK_TYPES: readonly TaskType[] = ['video', 'text', 'test', 'checklist', 'workplace_check', 'photo', 'practical', 'longread'];
export const TASK_STATUSES: readonly TaskStatus[] = ['draft', 'published', 'archived'];

/** Stage 28.3: the look of each type of task, as in the reference (an icon on a colour). */
const TASK_LOOK: Record<TaskType, { icon: LineIconName; color: string; label: string }> = {
  video: { icon: 'video', color: '#0369a1', label: 'typeVideo' },
  text: { icon: 'text', color: '#4f46e5', label: 'typeText' },
  test: { icon: 'task', color: '#6d28d9', label: 'typeTest' },
  checklist: { icon: 'task', color: '#067647', label: 'typeChecklist' },
  workplace_check: { icon: 'shield', color: '#d97706', label: 'typeWorkplaceCheck' },
  photo: { icon: 'camera', color: '#be185d', label: 'typePhoto' },
  practical: { icon: 'pen', color: '#b91c1c', label: 'typePractical' },
  longread: { icon: 'layers', color: '#0f766e', label: 'typeLongread' },
};

export function lookOf(type: string) {
  return TASK_LOOK[type as TaskType] ?? TASK_LOOK.text;
}

export function typeLabel(t: TFunction, type: string) {
  return t(`admin.lessons.${lookOf(type).label}`);
}

export function TypeTile({ type, size = 40 }: { type: string; size?: number }) {
  const look = lookOf(type);
  return <span aria-hidden="true" className="lr-tile" style={{ background: look.color, width: size, height: size }}><LineIcon name={look.icon} /></span>;
}

export type Task = LessonWithCourseSummary;

export function statusTone(status: string): 'ok' | 'warn' | undefined {
  return status === 'published' ? 'ok' : status === 'draft' ? 'warn' : undefined;
}
