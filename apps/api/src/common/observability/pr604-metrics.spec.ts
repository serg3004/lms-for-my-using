import { jest } from '@jest/globals';
import { BadRequestException, ForbiddenException, InternalServerErrorException } from '@nestjs/common';
import type { Counter } from 'prom-client';

import { AssessmentAttemptsService } from '../../modules/assessment-attempts/assessment-attempts.service.js';
import { AssessmentExportsService } from '../../modules/assessment-attempts/assessment-exports.service.js';
import { AssessmentAttemptReportService } from '../../modules/assessment-attempts/assessment-attempt-report.service.js';
import { AssessmentResultsService } from '../../modules/assessment-attempts/assessment-results.service.js';
import { LongreadMarksService } from '../../modules/longreads/longread-marks.service.js';
import { LongreadReaderService } from '../../modules/longreads/longread-reader.service.js';
import { LongreadVersionsService } from '../../modules/longreads/longread-versions.service.js';
import { CourseAnalyticsService } from '../../modules/reports/course-analytics.service.js';
import { ReportsService } from '../../modules/reports/reports.service.js';
import { sendMail } from '../mail/mailer.js';
import { telegramGateway } from '../telegram/telegram.js';
import {
  assessmentAttempts, countOutcome, longreadEvents, notificationDeliveries, observeReport, outcomeOf, reportBuildDuration,
} from './metrics.js';

async function value(counter: Counter<string>, labels: Record<string, string>) {
  const found = (await counter.get()).values.find((sample) => Object.entries(labels).every(([key, expected]) => sample.labels[key] === expected));
  return found?.value ?? 0;
}

async function bucketCount(report: string, outcome: string) {
  const found = (await reportBuildDuration.get()).values.find((sample) =>
    sample.metricName === 'lms_report_build_duration_seconds_count' && sample.labels.report === report && sample.labels.outcome === outcome);
  return found?.value ?? 0;
}

/** Builds a service without its constructor and replaces the method that does the work, so only the counting is under test. */
function stubbed<T extends object>(Service: { prototype: T }, method: string, result: () => Promise<unknown>): T {
  const instance = Object.create(Service.prototype) as Record<string, unknown>;
  instance[method] = result;
  return instance as T;
}

describe('PR 604: outcome helpers', () => {
  it('tells a refused or wrong request from a failure', () => {
    expect(outcomeOf(new BadRequestException())).toBe('rejected');
    expect(outcomeOf(new ForbiddenException())).toBe('rejected');
    expect(outcomeOf(new InternalServerErrorException())).toBe('error');
    expect(outcomeOf(new Error('boom'))).toBe('error');
  });

  it('counts ok, rejected and error with the event and rethrows', async () => {
    const before = { ok: await value(longreadEvents, { event: 'x', outcome: 'ok' }), rejected: await value(longreadEvents, { event: 'x', outcome: 'rejected' }), error: await value(longreadEvents, { event: 'x', outcome: 'error' }) };
    await countOutcome(longreadEvents, 'x', async () => 1);
    await expect(countOutcome(longreadEvents, 'x', async () => { throw new BadRequestException(); })).rejects.toThrow();
    await expect(countOutcome(longreadEvents, 'x', async () => { throw new Error('boom'); })).rejects.toThrow('boom');
    expect(await value(longreadEvents, { event: 'x', outcome: 'ok' })).toBe(before.ok + 1);
    expect(await value(longreadEvents, { event: 'x', outcome: 'rejected' })).toBe(before.rejected + 1);
    expect(await value(longreadEvents, { event: 'x', outcome: 'error' })).toBe(before.error + 1);
  });

  it('times a report with its name and outcome', async () => {
    const ok = await bucketCount('t_report', 'success');
    const failed = await bucketCount('t_report', 'error');
    await observeReport('t_report', async () => 1);
    await expect(observeReport('t_report', async () => { throw new Error('x'); })).rejects.toThrow('x');
    expect(await bucketCount('t_report', 'success')).toBe(ok + 1);
    expect(await bucketCount('t_report', 'error')).toBe(failed + 1);
  });
});

describe('PR 604: message delivery', () => {
  const originalEnv = process.env;
  afterEach(() => { process.env = originalEnv; jest.restoreAllMocks(); });

  it('counts an email as sent, failed or skipped for a person without a mailbox', async () => {
    process.env = { ...originalEnv, BREVO_API_KEY: 'xkeysib-1', MAIL_FROM: 'LMS <sender@example.com>' };
    delete process.env['RESEND_API_KEY'];
    const sent = await value(notificationDeliveries, { channel: 'email', outcome: 'sent' });
    const failed = await value(notificationDeliveries, { channel: 'email', outcome: 'failed' });
    const skipped = await value(notificationDeliveries, { channel: 'email', outcome: 'skipped' });

    const fetchSpy = jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 201 })).mockResolvedValueOnce(new Response('{}', { status: 500 }));
    await sendMail({ to: 'anna@example.com', subject: 's', text: 't' });
    await expect(sendMail({ to: 'anna@example.com', subject: 's', text: 't' })).rejects.toThrow();
    await expect(sendMail({ to: 'someone@no-email.invalid', subject: 's', text: 't' })).rejects.toThrow();
    expect(fetchSpy).toHaveBeenCalledTimes(2);

    expect(await value(notificationDeliveries, { channel: 'email', outcome: 'sent' })).toBe(sent + 1);
    expect(await value(notificationDeliveries, { channel: 'email', outcome: 'failed' })).toBe(failed + 1);
    expect(await value(notificationDeliveries, { channel: 'email', outcome: 'skipped' })).toBe(skipped + 1);
  });

  it('counts a Telegram message as sent or failed', async () => {
    process.env = { ...originalEnv, TELEGRAM_BOT_TOKEN: '123:abc' };
    const sent = await value(notificationDeliveries, { channel: 'telegram', outcome: 'sent' });
    const failed = await value(notificationDeliveries, { channel: 'telegram', outcome: 'failed' });
    jest.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('{}', { status: 200 })).mockResolvedValueOnce(new Response('{}', { status: 403 }));
    await telegramGateway.send('1', 'text');
    await expect(telegramGateway.send('1', 'text')).rejects.toMatchObject({ code: 'blocked' });
    expect(await value(notificationDeliveries, { channel: 'telegram', outcome: 'sent' })).toBe(sent + 1);
    expect(await value(notificationDeliveries, { channel: 'telegram', outcome: 'failed' })).toBe(failed + 1);
  });
});

describe('PR 604: longreads and test attempts are counted where they happen', () => {
  const actor = { id: 'u', organizationId: 'o' } as never;

  it.each([
    ['chapter_opened', (ok: boolean) => stubbed(LongreadReaderService, 'visit', async () => { if (!ok) throw new Error('x'); return {}; }), (s: LongreadReaderService) => s.read('p' as never, actor)],
    ['chapter_completed', (ok: boolean) => stubbed(LongreadReaderService, 'visit', async () => { if (!ok) throw new Error('x'); return {}; }), (s: LongreadReaderService) => s.complete('p' as never, actor, { version: 1, chapter: 'c' })],
    ['published', (ok: boolean) => stubbed(LongreadVersionsService, 'publishObserved', async () => { if (!ok) throw new Error('x'); return {}; }), (s: LongreadVersionsService) => s.publish({} as never, 'o', 1, null)],
    ['mark_saved', (ok: boolean) => stubbed(LongreadMarksService, 'saveObserved', async () => { if (!ok) throw new Error('x'); return null; }), (s: LongreadMarksService) => s.save('p' as never, actor, 'b', {} as never)],
  ] as const)('longread event %s', async (event, make, run) => {
    const ok = await value(longreadEvents, { event, outcome: 'ok' });
    const error = await value(longreadEvents, { event, outcome: 'error' });
    await (run as (s: never) => Promise<unknown>)((make as (ok: boolean) => never)(true));
    await expect((run as (s: never) => Promise<unknown>)((make as (ok: boolean) => never)(false))).rejects.toThrow('x');
    expect(await value(longreadEvents, { event, outcome: 'ok' })).toBe(ok + 1);
    expect(await value(longreadEvents, { event, outcome: 'error' })).toBe(error + 1);
  });

  it.each([
    ['started', 'startAttemptObserved', (s: AssessmentAttemptsService) => s.startAttempt('a', 'u', 'o')],
    ['completed', 'createAttemptObserved', (s: AssessmentAttemptsService) => s.createAttempt('a', 'u', 'o', {} as never)],
  ] as const)('test attempt %s', async (event, method, run) => {
    const ok = await value(assessmentAttempts, { event, outcome: 'ok' });
    const rejected = await value(assessmentAttempts, { event, outcome: 'rejected' });
    const error = await value(assessmentAttempts, { event, outcome: 'error' });
    await run(stubbed(AssessmentAttemptsService, method, async () => ({})));
    await expect(run(stubbed(AssessmentAttemptsService, method, async () => { throw new BadRequestException(); }))).rejects.toThrow();
    await expect(run(stubbed(AssessmentAttemptsService, method, async () => { throw new Error('grading failed'); }))).rejects.toThrow('grading failed');
    expect(await value(assessmentAttempts, { event, outcome: 'ok' })).toBe(ok + 1);
    expect(await value(assessmentAttempts, { event, outcome: 'rejected' })).toBe(rejected + 1);
    expect(await value(assessmentAttempts, { event, outcome: 'error' })).toBe(error + 1);
  });
});

describe('PR 604: every named report is timed', () => {
  const actor = {} as never;

  it.each([
    ['admin_dashboard', stubbed(ReportsService, 'getAdminDashboardObserved', async () => ({})), (s: ReportsService) => s.getAdminDashboard(actor)],
    ['course_analytics', stubbed(CourseAnalyticsService, 'getCoursesObserved', async () => ({})), (s: CourseAnalyticsService) => s.getCourses(actor, {} as never)],
    ['course_report', stubbed(CourseAnalyticsService, 'getCourseReportObserved', async () => ({})), (s: CourseAnalyticsService) => s.getCourseReport(actor, 'c', {} as never)],
    ['user_report', stubbed(CourseAnalyticsService, 'getUserReportObserved', async () => ({})), (s: CourseAnalyticsService) => s.getUserReport(actor, 'u', {} as never)],
    ['course_analytics_export', stubbed(CourseAnalyticsService, 'exportObserved', async () => ({})), (s: CourseAnalyticsService) => s.export(actor, {} as never)],
    ['assessment_analytics', stubbed(AssessmentResultsService, 'getAssessmentAnalyticsObserved', async () => ({})), (s: AssessmentResultsService) => s.getAssessmentAnalytics('a', actor, {} as never)],
    ['assessment_report', stubbed(AssessmentResultsService, 'getAssessmentReportObserved', async () => ({})), (s: AssessmentResultsService) => s.getAssessmentReport('a', actor)],
    ['assessment_export', stubbed(AssessmentExportsService, 'generateObserved', async () => ({})), (s: AssessmentExportsService) => (s as unknown as { generate(t: unknown, a: unknown, i: unknown): Promise<unknown> }).generate({}, actor, {})],
  ] as const)('%s', async (report, service, run) => {
    const before = await bucketCount(report, 'success');
    await (run as (s: never) => Promise<unknown>)(service as never);
    expect(await bucketCount(report, 'success')).toBe(before + 1);
  });

  it('assessment_attempt_pdf', async () => {
    const before = await bucketCount('assessment_attempt_pdf', 'error');
    const service = stubbed(AssessmentAttemptReportService, 'report', async () => { throw new Error('no report'); });
    await expect(service.pdf('a', actor, 'ru' as never)).rejects.toThrow('no report');
    expect(await bucketCount('assessment_attempt_pdf', 'error')).toBe(before + 1);
  });
});
