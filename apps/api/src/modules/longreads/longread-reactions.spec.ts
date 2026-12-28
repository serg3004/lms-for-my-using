import { BadRequestException, NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';

import { LongreadReactionsService } from './longread-reactions.service.js';

const actor = { id: 'user-1', organizationId: 'org-1' } as never;
const reaction = { id: 'block-1', type: 'reaction', content: { question: 'Как раздел?', emojis: ['👍', '🔥'] } };

function setup() {
  const prisma = {
    longreadPlacement: { findFirst: jest.fn<() => Promise<unknown>>().mockResolvedValue({ courseId: 'course-1', longreadId: 'longread-1' }) },
    longreadReaction: {
      groupBy: jest.fn<() => Promise<unknown>>().mockResolvedValue([{ blockId: 'block-1', emoji: '👍', _count: { _all: 3 } }]),
      findMany: jest.fn<() => Promise<unknown>>().mockResolvedValue([{ blockId: 'block-1', emoji: '👍' }]),
      upsert: jest.fn<(input: unknown) => Promise<unknown>>().mockResolvedValue({}),
      deleteMany: jest.fn<(input: unknown) => Promise<unknown>>().mockResolvedValue({}),
    },
  };
  const tabs = { type: 'tabs', content: { items: [{ blocks: [reaction] }] } };
  const reader = { snapshot: jest.fn<() => Promise<unknown>>().mockResolvedValue({ chapters: [{ blocks: [tabs, { ...reaction, id: 'hidden', hidden: true }] }] }) };
  return { prisma, service: new LongreadReactionsService(prisma as never, reader as never) };
}

describe('longread reactions', () => {
  it('counts the visible reaction blocks, also nested ones, and marks the own emoji', async () => {
    const { service } = setup();
    await expect(service.list({ longreadId: 'longread-1' }, actor)).resolves.toEqual({ 'block-1': { counts: { '👍': 3 }, mine: '👍' } });
  });

  it('keeps one emoji per person in the place it was read, and takes it back', async () => {
    const { prisma, service } = setup();
    await service.react({ lessonId: 'lesson-1' }, actor, 'block-1', '🔥');
    expect(prisma.longreadReaction.upsert.mock.calls[0]![0]).toMatchObject({ create: { place: 'course-1', blockId: 'block-1', userId: 'user-1', emoji: '🔥' } });
    await service.react({ longreadId: 'longread-1' }, actor, 'block-1', null);
    expect(prisma.longreadReaction.deleteMany.mock.calls[0]![0]).toMatchObject({ where: { longreadId: 'longread-1', place: 'standalone' } });
  });

  it('refuses an unknown block or an emoji that is not offered', async () => {
    const { service } = setup();
    await expect(service.react({ longreadId: 'longread-1' }, actor, 'other', '👍')).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.react({ longreadId: 'longread-1' }, actor, 'block-1', '💀')).rejects.toBeInstanceOf(BadRequestException);
  });
});
