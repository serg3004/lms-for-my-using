import i18next from 'i18next';
import { describe, expect, it } from 'vitest';

import '../i18n/index.js';
import { supportedLocales } from '../i18n/index.js';
import { describeNotification, markAllReadLocally, markReadLocally } from './notifications.js';
import type { NotificationSummary } from './api/types.js';

const t = ((key: string, options?: Record<string, unknown>) => {
  if (key === 'notifications.types.assessment_passed.title') return 'Test passed';
  if (key === 'notifications.types.assessment_passed.message') return `You passed "${options?.assessmentTitle}" with ${options?.percentage}%.`;
  return (options?.defaultValue as string) ?? key;
}) as never;

describe('describeNotification', () => {
  it('renders the title and message via i18n for a known type', () => {
    const notification: NotificationSummary = {
      id: 'n1',
      type: 'assessment_passed',
      data: { assessmentTitle: 'Safety Basics', percentage: 85 },
      link: '/learn/assessments/a1',
      readAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    expect(describeNotification(notification, t)).toEqual({
      title: 'Test passed',
      message: 'You passed "Safety Basics" with 85%.',
    });
  });

  it('falls back to the raw type when no translation exists', () => {
    const notification: NotificationSummary = {
      id: 'n2',
      type: 'unknown_type',
      data: {},
      link: null,
      readAt: null,
      createdAt: '2026-01-01T00:00:00.000Z',
    };

    expect(describeNotification(notification, t)).toEqual({
      title: 'unknown_type',
      message: '',
    });
  });
});

// PR 302 review fix: the observer-unavailable notification (and its PR 291 siblings, the same
// bug shape) previously had no i18n entry at all, so describeNotification() silently fell back to
// the raw type string with an empty message -- this checks the *real* locale resources (not a
// hand-written fake t()), in every supported locale, so a missing key can't ship silently again.
describe('checklist session notification types resolve in every supported locale (PR 302 review fix)', () => {
  const types = [
    'checklist_session_observer_unavailable',
    'checklist_session_pre_start_reminder',
    'checklist_session_incomplete_after_start_reminder',
    'checklist_session_message',
    'checklist_session_scheduled',
    'checklist_session_rescheduled',
    'checklist_session_deleted',
    'checklist_session_completed',
    'checklist_session_observer_deactivated',
    'checklist_instance_transferred',
    'checklist_scheduled',
    'checklist_task_assigned',
    'checklist_task_done',
    'checklist_task_accepted',
    'checklist_task_returned',
  ] as const;

  for (const locale of supportedLocales) {
    for (const type of types) {
      it(`${type} has a non-empty title and message in ${locale}`, () => {
        const t = i18next.getFixedT(locale);
        const notification: NotificationSummary = { id: 'n1', type, data: { sessionId: 's1', reason: 'Out sick', message: 'Bring your badge', checklistTitle: 'Opening shift' }, link: null, readAt: null, createdAt: '2026-01-01T00:00:00.000Z' };
        const { title, message } = describeNotification(notification, t);
        expect(title).not.toBe(type);
        expect(title.length).toBeGreaterThan(0);
        expect(message.length).toBeGreaterThan(0);
      });
    }
  }
});

const items: NotificationSummary[] = [
  { id: 'n1', type: 'assessment_passed', data: {}, link: null, readAt: null, createdAt: '2026-01-01T00:00:00.000Z' },
  { id: 'n2', type: 'assessment_failed', data: {}, link: null, readAt: '2026-01-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z' },
];

describe('markReadLocally', () => {
  it('sets readAt only on the matching unread notification', () => {
    const result = markReadLocally(items, 'n1', '2026-02-01T00:00:00.000Z');
    expect(result[0].readAt).toBe('2026-02-01T00:00:00.000Z');
    expect(result[1].readAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('leaves an already-read notification untouched', () => {
    const result = markReadLocally(items, 'n2', '2026-02-01T00:00:00.000Z');
    expect(result[1].readAt).toBe('2026-01-01T00:00:00.000Z');
  });
});

describe('markAllReadLocally', () => {
  it('sets readAt on every unread notification, keeping already-read timestamps', () => {
    const result = markAllReadLocally(items, '2026-02-01T00:00:00.000Z');
    expect(result[0].readAt).toBe('2026-02-01T00:00:00.000Z');
    expect(result[1].readAt).toBe('2026-01-01T00:00:00.000Z');
  });
});
