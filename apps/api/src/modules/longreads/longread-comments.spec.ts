import { jest } from '@jest/globals';

import { CourseAccessPolicy } from '../course-access/public.js';
import { LongreadCommentsService } from './longread-comments.service.js';

const actor = (id: string, roles: string[]) => ({ id, organizationId: 'org', email: `${id}@example.com`, roles }) as never;
const row = { id: 'c1', blockId: 'b1', authorId: 'writer', text: 'Fix the date', resolvedAt: null, createdAt: new Date(0), author: { firstName: 'Anna', lastName: 'Lee' } };

function service() {
  const comments = { findMany: jest.fn(async () => [row]), findFirst: jest.fn(async () => ({ authorId: 'writer' })), deleteMany: jest.fn(async () => ({ count: 1 })), create: jest.fn() };
  const prisma = { longreadDocument: { findFirst: jest.fn(async () => ({ id: 'doc' })) }, longreadBlock: { findFirst: jest.fn(async () => null) }, longreadBlockComment: comments };
  const entities = { assertAuthor: jest.fn(async () => undefined) };
  return { comments, service: new LongreadCommentsService(prisma as never, entities as never, new CourseAccessPolicy()) };
}

describe('longread block comments', () => {
  it('names the author and offers deleting to the author and the administrator only', async () => {
    const { service: subject } = service();
    await expect(subject.list('l', actor('writer', ['instructor']))).resolves.toEqual([expect.objectContaining({ author: 'Anna Lee', canDelete: true })]);
    await expect(subject.list('l', actor('boss', ['admin']))).resolves.toEqual([expect.objectContaining({ canDelete: true })]);
    await expect(subject.list('l', actor('other', ['instructor']))).resolves.toEqual([expect.objectContaining({ canDelete: false })]);
  });

  it('refuses to delete the comment of another instructor and to comment a foreign block', async () => {
    const { service: subject, comments } = service();
    await expect(subject.remove('l', actor('other', ['instructor']), 'c1')).rejects.toThrow('Only the author');
    expect(comments.deleteMany).not.toHaveBeenCalled();
    await expect(subject.add('l', actor('writer', ['instructor']), 'foreign', 'Hi')).rejects.toThrow('Block not found');
    expect(comments.create).not.toHaveBeenCalled();
  });
});
