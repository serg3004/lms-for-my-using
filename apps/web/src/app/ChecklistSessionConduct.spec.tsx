// Renders ConductScreen (and everything it composes -- Header, CriterionStepper, CriterionCard,
// PhotoAttachment, StructuredFeedback) with real React hooks and various session/instance states,
// mirroring AdminChecklistsPage.builder.spec.tsx's convention: no useState/useEffect mocking, since
// this component is driven entirely by props rather than InstructorChecklistReviewsPage's fragile
// positional hook order.
import '../i18n/index.js';

import { renderToStaticMarkup } from 'react-dom/server';
import type { TFunction } from 'i18next';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiClientError } from '../shared/apiClient.js';

const apiMocks = vi.hoisted(() => ({
  captureChecklistSessionLocation: vi.fn().mockResolvedValue({}),
  getConductChecklistSession: vi.fn(),
}));
vi.mock('../shared/api/checklistSessions.js', async () => {
  const actual = await vi.importActual<typeof import('../shared/api/checklistSessions.js')>('../shared/api/checklistSessions.js');
  return { ...actual, captureChecklistSessionLocation: apiMocks.captureChecklistSessionLocation, getConductChecklistSession: apiMocks.getConductChecklistSession };
});

const checklistsApiMocks = vi.hoisted(() => ({ getChecklistInstance: vi.fn() }));
vi.mock('../shared/api/checklists.js', async () => {
  const actual = await vi.importActual<typeof import('../shared/api/checklists.js')>('../shared/api/checklists.js');
  return { ...actual, getChecklistInstance: checklistsApiMocks.getChecklistInstance };
});

import { canCompleteSession, captureLocationBestEffort, completeBlockMessage, ChecklistSessionConduct, ConductScreen, describeGeoNotice, fetchConductData, formatElapsed, resolveConductStep, runMutation } from './ChecklistSessionConduct.js';
import { conductAnswerState, conductCriteria, conductOverviewGroups, nextConductStep } from './checklistConductOverview.js';
import { ChecklistConductOverview } from './ChecklistConductOverview.js';
import type { ChecklistInstanceSummary, ChecklistSessionSummary } from '../shared/api/types.js';

const t = ((key: string, fallback?: string) => fallback ?? key) as unknown as TFunction;

function session(overrides: Partial<ChecklistSessionSummary> = {}): ChecklistSessionSummary {
  return {
    id: 'session-1',
    organizationId: 'org-1',
    instanceId: 'instance-1',
    observerId: 'observer-1',
    status: 'in_progress',
    version: 2,
    scheduledAt: '2026-02-01T09:00:00.000Z',
    durationMinutes: null,
    startedAt: '2026-02-01T09:05:00.000Z',
    pausedAt: null,
    locationCapturePolicy: 'off',
    timezone: 'UTC',
    overdue: false,
    strengths: null,
    developmentAreas: null,
    nextSteps: null,
    observerUnavailableReason: null,
    observerUnavailableAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-02-01T09:05:00.000Z',
    checklist: { id: 'checklist-1', title: 'Opening shift checklist' },
    learner: { id: 'learner-1', firstName: 'Leo', lastName: 'Learner', email: 'learner@example.invalid' },
    observer: { id: 'observer-1', firstName: 'Olga', lastName: 'Observer', email: 'observer@example.invalid' },
    result: { instanceStatus: 'in_progress', percentage: 40, passed: false, scored: true, visible: true },
    ...overrides,
  };
}

function instance(overrides: Partial<ChecklistInstanceSummary> = {}): ChecklistInstanceSummary {
  return {
    id: 'instance-1',
    organizationId: 'org-1',
    checklistId: 'checklist-1',
    userId: 'learner-1',
    assignedBy: 'observer-1',
    reviewerId: null,
    reviewAssignedAt: null,
    reviewAssignedBy: null,
    status: 'in_progress',
    totalScore: 4,
    maxScore: 10,
    percentage: 40,
    passed: false,
    dueAt: null,
    submittedAt: null,
    completedAt: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-02-01T09:05:00.000Z',
    checklist: {
      id: 'checklist-1',
      organizationId: 'org-1',
      title: 'Opening shift checklist',
      description: 'Complete before serving the first customer.',
      status: 'published',
      scoringMode: 'sum_points',
      passThreshold: 80,
      scaleLevels: null,
      requiresReview: true,
      createdBy: 'admin-1',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      items: [
        {
          id: 'item-1', checklistId: 'checklist-1', order: 1, text: 'Rate the greeting', points: 10,
          isRequired: true, photoRequired: false, weight: 1, allowSkip: false, autoSkipUnanswered: false,
          scaleId: 'scale-1', groupId: null,
          scale: { id: 'scale-1', name: 'Quality', levels: [{ value: 1, label: 'Poor', score: 0 }, { value: 2, label: 'Great', score: 10 }] },
        },
        {
          id: 'item-2', checklistId: 'checklist-1', order: 2, text: 'Check the till float', points: 10,
          isRequired: true, photoRequired: true, weight: 1, allowSkip: true, autoSkipUnanswered: false,
          scaleId: null, groupId: null, scale: null,
        },
      ],
    },
    results: [
      { id: 'result-1', itemId: 'item-1', checked: false, scaleLevel: 2, points: 10, photoUrl: null, photoFileName: null, comment: 'Warm greeting', reviewStatus: 'pending', reviewComment: null, reviewedBy: null, reviewedAt: null },
      { id: 'result-2', itemId: 'item-2', checked: false, scaleLevel: null, points: 0, photoUrl: 'https://example.invalid/photo.jpg', photoFileName: 'till.jpg', comment: null, reviewStatus: 'pending', reviewComment: null, reviewedBy: null, reviewedAt: null },
    ],
    ...overrides,
  };
}

describe('captureLocationBestEffort', () => {
  afterEach(() => {
    apiMocks.captureChecklistSessionLocation.mockClear();
    delete (globalThis.navigator as { geolocation?: unknown }).geolocation;
  });

  it('is a no-op when the session policy is off', async () => {
    const outcome = await captureLocationBestEffort('session-1', 'start', 'off');
    expect(apiMocks.captureChecklistSessionLocation).not.toHaveBeenCalled();
    expect(outcome).toBe('off');
  });

  it('reports unavailable when the browser has no geolocation API', async () => {
    const outcome = await captureLocationBestEffort('session-1', 'start', 'optional');
    expect(apiMocks.captureChecklistSessionLocation).toHaveBeenCalledWith('session-1', 'start', { status: 'unavailable' });
    expect(outcome).toBe('unavailable');
  });

  it('reports captured coordinates on a successful getCurrentPosition', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (success: (position: unknown) => void) => {
          success({ coords: { latitude: 1.5, longitude: 2.5, accuracy: 10 } });
        },
      },
    });
    const outcome = await captureLocationBestEffort('session-1', 'end', 'required');
    expect(apiMocks.captureChecklistSessionLocation).toHaveBeenCalledWith('session-1', 'end', {
      status: 'captured', latitude: 1.5, longitude: 2.5, accuracyMeters: 10,
    });
    expect(outcome).toBe('captured');
  });

  it('reports denied when the browser rejects the permission', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: unknown, error: (err: unknown) => void) => {
          error({ code: 1, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
        },
      },
    });
    const outcome = await captureLocationBestEffort('session-1', 'start', 'optional');
    expect(apiMocks.captureChecklistSessionLocation).toHaveBeenCalledWith('session-1', 'start', { status: 'denied' });
    expect(outcome).toBe('denied');
  });

  it('reports unavailable (not denied) for a non-permission getCurrentPosition error, e.g. POSITION_UNAVAILABLE', async () => {
    Object.defineProperty(globalThis.navigator, 'geolocation', {
      configurable: true,
      value: {
        getCurrentPosition: (_success: unknown, error: (err: unknown) => void) => {
          error({ code: 2, PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 });
        },
      },
    });
    const outcome = await captureLocationBestEffort('session-1', 'start', 'optional');
    expect(apiMocks.captureChecklistSessionLocation).toHaveBeenCalledWith('session-1', 'start', { status: 'unavailable' });
    expect(outcome).toBe('unavailable');
  });
});

describe('completeBlockMessage (stage 27.18)', () => {
  it('turns the refusals of the server into the texts of the screen and leaves other errors alone', () => {
    expect(completeBlockMessage('The place of the check is required: allow the location and try again', t)).toContain('without the place');
    expect(completeBlockMessage('A photo made on the spot is required: attach at least one photo to the check', t)).toContain('without a photo');
    expect(completeBlockMessage('Feedback is required', t)).toBeNull();
  });
});

describe('describeGeoNotice', () => {
  it('clears the notice for a captured or off outcome', () => {
    expect(describeGeoNotice('captured', 'optional', t)).toBeNull();
    expect(describeGeoNotice('off', 'required', t)).toBeNull();
  });

  it('warns (not errors) on denied/unavailable under a non-required policy', () => {
    expect(describeGeoNotice('denied', 'optional', t)).toMatchObject({ tone: 'warning', message: expect.stringContaining('denied') });
    expect(describeGeoNotice('unavailable', 'optional', t)).toMatchObject({ tone: 'warning', message: expect.stringContaining('could not be determined') });
  });

  it('escalates to an error and mentions the admin override under a required policy', () => {
    const notice = describeGeoNotice('denied', 'required', t);
    expect(notice).toMatchObject({ tone: 'error' });
    expect(notice?.message).toContain('An admin can record it on your behalf.');
  });
});

describe('runMutation', () => {
  function handlers() {
    return { setBusy: vi.fn(), setError: vi.fn(), onConflict: vi.fn(), fallbackMessage: 'fallback' };
  }

  it('toggles busy and clears error around a successful call', async () => {
    const h = handlers();
    await runMutation(async () => undefined, h);
    expect(h.setBusy.mock.calls).toEqual([[true], [false]]);
    expect(h.setError).toHaveBeenCalledWith(null);
    expect(h.onConflict).not.toHaveBeenCalled();
  });

  it('routes a 409 to onConflict, not setError', async () => {
    const h = handlers();
    await runMutation(async () => { throw new ApiClientError('stale', 409); }, h);
    expect(h.onConflict).toHaveBeenCalledTimes(1);
    expect(h.setError).toHaveBeenCalledWith(null);
  });

  it('routes a non-409 ApiClientError message to setError', async () => {
    const h = handlers();
    await runMutation(async () => { throw new ApiClientError('bad request', 400); }, h);
    expect(h.setError).toHaveBeenLastCalledWith('bad request');
    expect(h.onConflict).not.toHaveBeenCalled();
  });

  it('falls back to the generic message for a non-ApiClientError failure', async () => {
    const h = handlers();
    await runMutation(async () => { throw new Error('boom'); }, h);
    expect(h.setError).toHaveBeenLastCalledWith('fallback');
  });
});

// PR 319: structured feedback moved from a permanently-visible block to a stepper step after the
// last criterion. Stepping there needs a real click (this file's convention is renderToStaticMarkup
// + positional useState mocking, and ConductScreen's tree is too deep for that to stay robust), so
// the step-selection logic itself is tested here in isolation instead of via a full render.
describe('resolveConductStep', () => {
  it('adds one trailing step (feedback) beyond the last criterion', () => {
    expect(resolveConductStep(2, 0)).toMatchObject({ boundedIndex: 0, totalSteps: 3, isFeedbackStep: false, isLastStep: false });
    expect(resolveConductStep(2, 1)).toMatchObject({ boundedIndex: 1, totalSteps: 3, isFeedbackStep: false, isLastStep: false });
    expect(resolveConductStep(2, 2)).toMatchObject({ boundedIndex: 2, totalSteps: 3, isFeedbackStep: true, isLastStep: true });
  });

  it('clamps a requested index into range on either side', () => {
    expect(resolveConductStep(2, -1).boundedIndex).toBe(0);
    expect(resolveConductStep(2, 99).boundedIndex).toBe(2);
  });

  it('is feedback-only (step 0 is the last step) for a checklist with no items', () => {
    expect(resolveConductStep(0, 0)).toMatchObject({ boundedIndex: 0, totalSteps: 1, isFeedbackStep: true, isLastStep: true });
  });

  it('ends on the last criterion when the sheet has no feedback section (PR 368)', () => {
    expect(resolveConductStep(2, 99, false, false)).toMatchObject({ boundedIndex: 1, totalSteps: 2, isFeedbackStep: false, isLastStep: true });
    expect(resolveConductStep(2, 99, true, false)).toMatchObject({ boundedIndex: 2, totalSteps: 3, isFeedbackStep: false, isLastStep: true });
  });

  it('places general information before criteria when context fields exist', () => {
    expect(resolveConductStep(2, 0, true)).toMatchObject({ isContextStep: true, itemIndex: -1, totalSteps: 4 });
    expect(resolveConductStep(2, 1, true)).toMatchObject({ isContextStep: false, itemIndex: 0, isFeedbackStep: false });
    expect(resolveConductStep(2, 3, true)).toMatchObject({ isFeedbackStep: true, isLastStep: true });
  });
});

describe('formatElapsed', () => {
  it('formats under an hour as mm:ss', () => {
    expect(formatElapsed(65_000)).toBe('01:05');
  });
  it('formats an hour or more as h:mm:ss', () => {
    expect(formatElapsed(3_661_000)).toBe('1:01:01');
  });
});

describe('fetchConductData', () => {
  it('loads the assignment-scoped conduct payload', async () => {
    const s = session();
    const i = instance();
    apiMocks.getConductChecklistSession.mockResolvedValueOnce(s);
    checklistsApiMocks.getChecklistInstance.mockResolvedValueOnce(i);
    await expect(fetchConductData('session-1')).resolves.toEqual({ session: s, instance: i });
    expect(apiMocks.getConductChecklistSession).toHaveBeenCalledWith('session-1');
  });
});

describe('ChecklistSessionConduct (loading state)', () => {
  it('renders without crashing before the async load resolves', () => {
    expect(() =>
      renderToStaticMarkup(<ChecklistSessionConduct sessionId="session-1" onBack={vi.fn()} t={t} />),
    ).not.toThrow();
  });
});

describe('ConductScreen (real hooks)', () => {
  const onBack = vi.fn();
  const onReload = vi.fn().mockResolvedValue(undefined);
  const onMutate = vi.fn();

  it('renders the scheduled state with a Start button and no criterion stepper', () => {
    const html = renderToStaticMarkup(
      <ConductScreen data={{ session: session({ status: 'scheduled', startedAt: null }), instance: instance() }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
    );
    expect(html).toContain('Start session');
    expect(html).not.toContain('Structured feedback');
    expect(html).toContain('Past sessions');
  });

  it('PR 456: a free pass has no block with the employee name, an assigned one keeps it', () => {
    const render = (accessMode: 'free' | 'assigned') => {
      const base = instance();
      return renderToStaticMarkup(
        <ConductScreen data={{ session: session({ status: 'in_progress' }), instance: { ...base, checklist: { ...base.checklist!, accessMode } } }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
      );
    };
    const free = render('free'), assigned = render('assigned');
    expect(free).not.toContain('Leo Learner');
    expect(free).toContain('Opening shift checklist');
    expect(assigned).toContain('Leo Learner');
  });

  it('renders the in_progress state on its first criterion, with Back disabled and Next available (feedback is a later step, PR 319)', () => {
    const html = renderToStaticMarkup(
      <ConductScreen data={{ session: session({ status: 'in_progress' }), instance: instance() }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
    );
    expect(html).toContain('Rate the greeting');
    expect(html).toContain('Great');
    // PR 406а: the person filling a sheet never sees points on the answer buttons
    expect(html).not.toContain('Great (10)');
    expect(html).not.toContain('(10)');
    expect(html).toContain('Criterion {{index}} / {{total}}');
    expect(html).not.toContain('Structured feedback');
    expect(html).not.toContain('Past sessions');
    expect(html).toContain('Next');
    expect(html).toContain('Complete before serving the first customer.');
    expect(html).not.toMatch(/<button\b[^>]*>Complete<\/button>/);
  });

  it('renders the paused state with a Resume button', () => {
    const html = renderToStaticMarkup(
      <ConductScreen data={{ session: session({ status: 'paused', pausedAt: '2026-02-01T09:10:00.000Z' }), instance: instance() }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
    );
    expect(html).toContain('Resume');
  });

  it('PR 421: the sheet photos are at hand during the pass, folded and counted, and not before the start', () => {
    const photos = [
      { id: 'p1', caption: 'Схема', order: 0, updatedAt: '2026-11-05T00:00:00.000Z' },
      { id: 'p2', caption: '', order: 1, updatedAt: '2026-11-05T00:00:00.000Z' },
    ];
    const withPhotos = (status: 'scheduled' | 'in_progress') => {
      const base = instance();
      return renderToStaticMarkup(
        <ConductScreen data={{ session: session({ status }), instance: { ...base, checklist: { ...base.checklist!, photos } } }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
      );
    };
    expect(withPhotos('in_progress').replace(/<!-- -->/g, '')).toMatch(/<details><summary[^>]*>Изображения \(2\)/);
    // PR 445: the pictures come first, above the title of the sheet.
    const shown = withPhotos('in_progress').replace(/<!-- -->/g, '');
    expect(shown.indexOf('<details>')).toBeLessThan(shown.indexOf('Opening shift checklist'));
    expect(withPhotos('scheduled')).not.toContain('Изображения (');
    const none = renderToStaticMarkup(
      <ConductScreen data={{ session: session({ status: 'in_progress' }), instance: instance() }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
    );
    expect(none).not.toContain('Изображения (');
  });

  it('renders required context fields as the first step and blocks Next while empty', () => {
    const fieldId = '77777777-7777-4777-8777-777777777777';
    const html = renderToStaticMarkup(
      <ConductScreen
        data={{ session: session({ status: 'in_progress', contextFieldsSnapshot: [{ id: fieldId, label: 'Store number', type: 'text', required: true, order: 0 }] }), instance: instance() }}
        onBack={onBack} onReload={onReload} onMutate={onMutate} t={t}
      />,
    );
    expect(html).toContain('General information');
    expect(html).toContain('Store number');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*>Next<\/button>/);
  });

  it('renders the completed state with a passed result banner and saved feedback', () => {
    const html = renderToStaticMarkup(
      <ConductScreen
        data={{
          session: session({ status: 'completed', strengths: 'Great attention to detail', developmentAreas: 'Speed', nextSteps: 'Practice weekly' }),
          instance: instance({ status: 'completed', passed: true, percentage: 90, totalScore: 9, maxScore: 10 }),
        }}
        onBack={onBack}
        onReload={onReload}
        onMutate={onMutate}
        t={t}
      />,
    );
    expect(html).toContain('Passed');
    expect(html).toContain('Great attention to detail');
  });

  it('renders the photo-attachment control for a criterion with photoRequired at step 0', () => {
    const withPhotoFirst = instance();
    withPhotoFirst.checklist!.items = [...withPhotoFirst.checklist!.items].reverse();
    const html = renderToStaticMarkup(
      <ConductScreen data={{ session: session({ status: 'in_progress' }), instance: withPhotoFirst }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
    );
    expect(html).toContain('Check the till float');
    expect(html).toContain('Replace');
  });

  it('PR 330: opens the camera directly for photos only when the checklist forbids gallery photos', () => {
    const photoFirst = (forbidGalleryPhotos: boolean) => {
      const data = instance();
      data.checklist!.items = [...data.checklist!.items].reverse();
      data.checklist!.forbidGalleryPhotos = forbidGalleryPhotos;
      return renderToStaticMarkup(
        <ConductScreen data={{ session: session({ status: 'in_progress' }), instance: data }} onBack={onBack} onReload={onReload} onMutate={onMutate} t={t} />,
      );
    };
    expect(photoFirst(true)).toContain('capture="environment"');
    expect(photoFirst(false)).not.toContain('capture=');
  });

  it('renders a checklist with no items without crashing', () => {
    expect(() =>
      renderToStaticMarkup(
        <ConductScreen
          data={{ session: session({ status: 'in_progress' }), instance: instance({ checklist: { ...instance().checklist!, items: [] } }) }}
          onBack={onBack}
          onReload={onReload}
          onMutate={onMutate}
          t={t}
        />,
      ),
    ).not.toThrow();
  });
});

describe('canCompleteSession (PR 330)', () => {
  it('needs every required criterion answered on a strict checklist', () => {
    expect(canCompleteSession('in_progress', false, 1, 2)).toBe(false);
    expect(canCompleteSession('in_progress', false, 2, 2)).toBe(true);
  });

  it('does not block Complete on a checklist that allows finishing incomplete', () => {
    expect(canCompleteSession('in_progress', true, 0, 2)).toBe(true);
  });

  it('never opens Complete outside an in-progress session', () => {
    expect(canCompleteSession('paused', true, 2, 2)).toBe(false);
    expect(canCompleteSession('scheduled', true, 0, 2)).toBe(false);
  });
});


describe('conduct sheet overview and navigation (PR 347)', () => {
  it('uses explicit answer state, including a negative answer and a skip', () => {
    const item = instance().checklist!.items[0]!;
    const result = instance().results[0]!;
    expect(conductAnswerState(item, { ...result, checked: false, scaleLevel: null, answerState: 'answered' }, 'sum_points')).toBe('answered');
    expect(conductAnswerState(item, { ...result, answerState: 'skipped' }, 'sum_points')).toBe('skipped');
    expect(conductAnswerState(item, { ...result, checked: true, answerState: 'unanswered' }, 'sum_points')).toBe('unanswered');
    expect(conductAnswerState(item, undefined, 'sum_points')).toBe('unanswered');
  });

  it('recognizes legacy checkbox and zero-valued scale answers without altering completion rules', () => {
    const item = { ...instance().checklist!.items[0]!, scale: null };
    const result = instance().results[0]!;
    expect(conductAnswerState(item, { ...result, checked: true }, 'sum_points')).toBe('answered');
    expect(conductAnswerState(item, { ...result, checked: false, scaleLevel: null }, 'sum_points')).toBe('unanswered');
    expect(conductAnswerState(item, { ...result, scaleLevel: 0 }, 'scale')).toBe('answered');
    expect(conductAnswerState(instance().checklist!.items[0]!, { ...result, scaleLevel: 1 }, 'sum_points')).toBe('answered');
    expect(conductAnswerState(instance().checklist!.items[0]!, { ...result, scaleLevel: 99 }, 'sum_points')).toBe('unanswered');
    expect(canCompleteSession('in_progress', false, 0, 1)).toBe(false);
  });

  it('keeps a marked criterion with missing required photo unanswered and visible', () => {
    const item = { ...instance().checklist!.items[1]!, groupId: null };
    const result = { ...instance().results[1]!, checked: true, photoUrl: null, photoFileName: null, answerState: 'answered' as const };
    expect(conductAnswerState(item, result, 'sum_points')).toBe('unanswered');
    expect(conductAnswerState(item, { ...result, photoFileName: 'evidence.jpg' }, 'sum_points')).toBe('answered');
    expect(conductAnswerState(item, { ...result, answerState: 'skipped' }, 'sum_points')).toBe('skipped');
  });

  it('groups snapshot criteria in group order, retains original step indices, and handles legacy/orphan groups', () => {
    const data = instance();
    const first = { ...data.checklist!.items[0]!, groupId: 'second' };
    const other = { ...data.checklist!.items[1]!, groupId: 'missing' };
    const groups = [{ id: 'second', checklistId: 'checklist-1', title: 'Second', order: 2 }, { id: 'first', checklistId: 'checklist-1', title: 'First', order: 1 }];
    const criteria = conductCriteria([first, { ...first, id: 'item-3', groupId: 'first' }, other], data.results, 'sum_points');
    const output = conductOverviewGroups(criteria, groups, false);
    expect(output.map(({ id }) => id)).toEqual(['first', 'second', null]);
    expect(output.flatMap(({ criteria: rows }) => rows.map(({ index }) => index))).toEqual([1, 0, 2]);
    expect(groups.map(({ id }) => id)).toEqual(['second', 'first']);
  });

  it('filters addressed criteria and skips them only on Next, preserving context/feedback indices', () => {
    const data = instance();
    const items = [...data.checklist!.items, { ...data.checklist!.items[0]!, id: 'unanswered' }];
    const criteria = conductCriteria(items, data.results.map((result, index) => ({ ...result, answerState: index === 0 ? 'answered' : 'skipped' })), 'sum_points');
    expect(conductOverviewGroups(criteria, [], true).flatMap(({ criteria: rows }) => rows.map(({ item }) => item.id))).toEqual(['unanswered']);
    expect(nextConductStep(criteria, 0, false, false)).toBe(1);
    expect(nextConductStep(criteria, 0, false, true)).toBe(2);
    expect(nextConductStep(criteria, 0, true, true)).toBe(3);
    expect(nextConductStep(criteria, 3, true, true)).toBe(4);
    expect(nextConductStep([], 0, true, true)).toBe(1);
    expect(nextConductStep([], 0, false, true)).toBe(0);
  });

  it('renders native overview buttons with text statuses, current step and save locks', () => {
    const data = instance();
    const criteria = conductCriteria(data.checklist!.items, data.results.map((result) => ({ ...result, answerState: 'skipped' })), 'sum_points');
    const html = renderToStaticMarkup(<ChecklistConductOverview criteria={criteria} groups={[]} hideAnswered={false} currentItemIndex={0} disabled onSelect={() => undefined} t={t} />);
    expect(html).toContain('aria-current="step"');
    expect(html).toContain('skipped');
    expect(html.match(/<button[^>]*disabled=""/g)).toHaveLength(2);
    expect(html).toContain('<ul');
  });

  it('explains an empty filtered overview', () => {
    const html = renderToStaticMarkup(<ChecklistConductOverview criteria={[]} groups={[]} hideAnswered currentItemIndex={0} disabled={false} onSelect={() => undefined} t={t} />);
    expect(html).toContain('No unanswered criteria.');
  });
});
