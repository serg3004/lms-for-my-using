import type { Prisma } from '@prisma/client';

/**
 * Work of an archived (dismissed) person is not waited for any more: it leaves every «overdue» number, the history stays.
 * An assignment to a group or a department has no person of its own and is always counted.
 */
export const expectedAssignee = {
  OR: [{ userId: null }, { user: { status: { not: 'archived' }, deletedAt: null } }],
} satisfies Prisma.AssignmentWhereInput;
