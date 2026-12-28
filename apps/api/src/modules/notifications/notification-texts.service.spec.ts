import { jest } from '@jest/globals';
import { BadRequestException } from '@nestjs/common';

import { buildInvitationMail } from '../auth/user-invitation.js';
import { escalationLetter } from './escalation-texts.js';
import { NotificationTextsService } from './notification-texts.service.js';

function make(stored: unknown = null) {
  const update = jest.fn<(args: unknown) => Promise<object>>().mockResolvedValue({});
  const tx = { $queryRaw: jest.fn(async () => []), organization: { findUniqueOrThrow: jest.fn(async () => ({ noticeTexts: stored })), update } };
  const prisma = {
    organization: { findUnique: jest.fn(async () => ({ noticeTexts: stored })) },
    $transaction: jest.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx)),
  };
  return { update, service: new NotificationTextsService(prisma as never, { record: jest.fn(async () => undefined) } as never) };
}

describe('own wording of letters and notices (stage 28.10)', () => {
  it('lists every letter and notice with its standard text and what may be filled in', async () => {
    const { items } = await make({ mail_invitation: { ru: { title: 'Ждём вас' } } }).service.list('org');
    const invitation = items.find((item) => item.key === 'mail_invitation')!;
    expect(invitation).toMatchObject({ kind: 'letter', required: ['link'], custom: { ru: { title: 'Ждём вас' } } });
    expect(invitation.placeholders.sort()).toEqual(['days', 'firstName', 'link', 'organizationName']);
    expect(items.find((item) => item.key === 'assignment_new')).toMatchObject({ kind: 'notice', placeholders: ['courseTitle'], custom: {} });
  });

  it('keeps one language of one text and removes it when both fields are emptied', async () => {
    const saved = make({ assignment_new: { en: { title: 'Old' } } });
    await saved.service.save('org', 'admin', { key: 'assignment_new', lang: 'ru', title: 'Новый курс', body: '{{courseTitle}} ждёт вас' });
    expect(saved.update).toHaveBeenCalledWith({ where: { id: 'org' }, data: { noticeTexts: { assignment_new: { en: { title: 'Old' }, ru: { title: 'Новый курс', body: '{{courseTitle}} ждёт вас' } } } } });
    const cleared = make({ assignment_new: { en: { title: 'Old' } } });
    await cleared.service.save('org', 'admin', { key: 'assignment_new', lang: 'en', title: '', body: '' });
    expect(cleared.update).toHaveBeenCalledWith({ where: { id: 'org' }, data: { noticeTexts: {} } });
  });

  it('refuses an unknown name, a lost link and an unknown text', async () => {
    const { service } = make();
    for (const input of [
      { key: 'assignment_new', lang: 'ru' as const, title: '', body: '{{password}}' },
      { key: 'mail_invitation', lang: 'ru' as const, title: '', body: 'Приходите' },
      { key: 'nothing', lang: 'ru' as const, title: 'x', body: '' },
    ]) await expect(service.save('org', 'admin', input)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('puts the own wording into the letter of its language only', () => {
    const own = { mail_invitation: { ru: { body: '{{firstName}}, вот ссылка: {{link}}' } } };
    const params = { firstName: 'Ира', organizationName: 'Acme', link: 'https://x.test/i', days: 7 };
    expect(buildInvitationMail('ru', params, own)).toEqual({ subject: 'Приглашение в Acme', text: 'Ира, вот ссылка: https://x.test/i' });
    expect(buildInvitationMail('en', params, own).text).toContain('You have been invited');
  });
});

describe('the wording of an escalation', () => {
  const facts = { name: 'Ахметова Айгерим', title: 'Охрана труда', date: '2026-12-01', score: null };

  it('is the standard one until the organization writes its own', () => {
    const letter = escalationLetter({}, 'overdue', 'ru', facts);

    expect(letter.subject).toBe('Требуется внимание');
    expect(letter.text).toContain('Просрочено обучение: Ахметова Айгерим');
  });

  it('carries the own heading and text with the values filled in', () => {
    const letter = escalationLetter({ escalation_overdue: { ru: { title: 'Долг', body: '{{name}}: {{title}}, {{date}}' } } }, 'overdue', 'ru', facts);

    expect(letter).toEqual({ subject: 'Долг', text: 'Ахметова Айгерим: Охрана труда, 2026-12-01', telegram: 'Долг\nАхметова Айгерим: Охрана труда, 2026-12-01' });
  });
});
