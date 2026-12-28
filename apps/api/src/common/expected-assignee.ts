import type { Prisma } from '@prisma/client';

/**
 * Work of an archived (dismissed) person is not waited for any more: it leaves every «overdue» number, the history stays.
 * An assignment to a group or a department has no person of its own and is always counted.
 */
export const expectedAssignee = {
  OR: [{ userId: null }, { user: { status: { not: 'archived' }, deletedAt: null } }],
} satisfies Prisma.AssignmentWhereInput;

/** The assignment rows without those of archived people, for counts made in code. */
export function withoutArchived<T extends { userId: string | null }>(rows: readonly T[], people: readonly { id: string; status: string }[]) {
  const archived = new Set(people.filter((person) => person.status === 'archived').map((person) => person.id));
  return rows.filter((row) => !row.userId || !archived.has(row.userId));
}
