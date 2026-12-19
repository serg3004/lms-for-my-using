import type { HomeActivityType } from '../../shared/api/adminHome.js';

export type Greeting = 'morning' | 'day' | 'evening' | 'night';

/** The greeting of the home page by the hour of the day. */
export function greetingFor(hour: number): Greeting {
  if (hour >= 5 && hour < 12) return 'morning';
  if (hour >= 12 && hour < 18) return 'day';
  if (hour >= 18 && hour < 23) return 'evening';
  return 'night';
}

export const ACTIVITY_TABS = ['all', 'learning', 'people', 'certificates'] as const;
export type ActivityTab = (typeof ACTIVITY_TABS)[number];

export const ACTIVITY_GROUP: Record<HomeActivityType, Exclude<ActivityTab, 'all'>> = {
  user_added: 'people',
  certificate_issued: 'certificates',
  assignment_created: 'learning',
  course_completed: 'learning',
};

/** Points of a line of values inside a box (the first value at the left edge, the last at the right edge). */
export function linePoints(values: readonly number[], width: number, height: number, max: number, pad = 6): string {
  const top = Math.max(1, max);
  const step = values.length > 1 ? width / (values.length - 1) : width;
  return values.map((value, index) => `${Math.round(index * step)},${Math.round(height - pad - (value / top) * (height - pad * 2))}`).join(' ');
}

/** The share of a part in the whole, as a whole percent (0 when the whole is empty). */
export function percentOf(part: number, whole: number): number {
  return whole <= 0 ? 0 : Math.round((part / whole) * 100);
}

/** Heat level 0..4 of an average progress, `null` (no pairs) stays out of the scale. */
export function heatLevel(value: number | null): 0 | 1 | 2 | 3 | 4 | null {
  if (value === null) return null;
  if (value >= 80) return 4;
  if (value >= 60) return 3;
  if (value >= 40) return 2;
  if (value >= 20) return 1;
  return 0;
}

const HIDDEN_KEY = 'lms.admin.gettingStartedHidden';

export function readOnboardingHidden(): boolean {
  try { return localStorage.getItem(HIDDEN_KEY) === '1'; } catch { return false; }
}

export function writeOnboardingHidden(hidden: boolean): void {
  try { if (hidden) localStorage.setItem(HIDDEN_KEY, '1'); else localStorage.removeItem(HIDDEN_KEY); } catch { /* the choice is kept for this visit only */ }
}
