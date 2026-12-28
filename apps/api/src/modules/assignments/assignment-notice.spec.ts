import { jest } from '@jest/globals';

import type { PrismaService } from '../../database/prisma.service.js';
import { announceAssignment } from './assignment-notice.js';

const assignment = { id: 'a1', organizationId: 'o1', userId: 'u1', groupId: null, departmentId: null, course: { title: 'Охрана труда' } };

function prisma(noticeTexts: unknown) {
  return {
    user: { findMany: () => Promise.resolve([{ id: 'u1', email: 'a@example.test', firstName: 'Айгерим', locale: 'ru' }]) },
    notification: { createMany: () => Promise.resolve({ count: 1 }) },
    notificationPreference: { findMany: () => Promise.resolve([]) },
    organization: { findUnique: () => Promise.resolve({ noticeTexts }) },
  } as unknown as PrismaService;
}

describe('the letter about a new course', () => {
  const saved = { ...process.env };
  let sent: { subject: string; text: string }[] = [];

  beforeEach(() => {
    sent = [];
    process.env['RESEND_API_KEY'] = 'test-key';
    process.env['MAIL_FROM'] = 'lms@example.test';
    process.env['FRONTEND_URL'] = 'https://lms.example';
    jest.spyOn(globalThis, 'fetch').mockImplementation((_url, init) => {
      sent.push(JSON.parse(String(init?.body)) as { subject: string; text: string });
      return Promise.resolve(new Response('{}', { status: 200 }));
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
    process.env = { ...saved };
  });

  it('is the standard one until the organization writes its own', async () => {
    await announceAssignment(prisma(null), assignment);

    expect(sent[0]).toMatchObject({ subject: 'Вам назначен курс' });
    expect(sent[0]!.text).toContain('Здравствуйте, Айгерим!');
  });

  it('carries the own heading and text of the organization, with the course and the link', async () => {
    await announceAssignment(prisma({ assignment_new: { ru: { title: 'Новая учёба', body: 'Пройдите «{{courseTitle}}».' } } }), assignment);

    expect(sent[0]).toMatchObject({ subject: 'Новая учёба', text: 'Пройдите «Охрана труда».\nhttps://lms.example/learn/assignments/a1' });
  });
});
