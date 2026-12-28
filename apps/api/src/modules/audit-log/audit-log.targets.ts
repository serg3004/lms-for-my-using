import type { PrismaService } from '../../database/prisma.service.js';

/** The column «Объект» of the journal: a record keeps the type and the id of what was changed, the screen shows its name. */
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** How many objects of one kind a search by name may match. */
const searchLimit = 200;

type Named = { id: string; name: string };
type Kind = {
  byIds: (prisma: PrismaService, organizationId: string, ids: string[]) => Promise<Named[]>;
  byName?: (prisma: PrismaService, organizationId: string, text: string) => Promise<string[]>;
};

const contains = (text: string) => ({ contains: text, mode: 'insensitive' as const });
const titled = (rows: Array<{ id: string; title: string }>) => rows.map((row) => ({ id: row.id, name: row.title }));
const idsOf = (rows: Array<{ id: string }>) => rows.map((row) => row.id);

const kinds: Record<string, Kind> = {
  user: {
    byIds: async (prisma, organizationId, ids) => (await prisma.user.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, firstName: true, lastName: true } }))
      .map((row) => ({ id: row.id, name: `${row.lastName} ${row.firstName}`.trim() })),
    byName: async (prisma, organizationId, text) => idsOf(await prisma.user.findMany({ where: { organizationId, OR: [{ firstName: contains(text) }, { lastName: contains(text) }] }, select: { id: true }, take: searchLimit })),
  },
  course: {
    byIds: async (prisma, organizationId, ids) => titled(await prisma.course.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true } })),
    byName: async (prisma, organizationId, text) => idsOf(await prisma.course.findMany({ where: { organizationId, title: contains(text) }, select: { id: true }, take: searchLimit })),
  },
  lesson: {
    byIds: async (prisma, organizationId, ids) => titled(await prisma.lesson.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true } })),
    byName: async (prisma, organizationId, text) => idsOf(await prisma.lesson.findMany({ where: { organizationId, title: contains(text) }, select: { id: true }, take: searchLimit })),
  },
  checklist: {
    byIds: async (prisma, organizationId, ids) => titled(await prisma.checklist.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, title: true } })),
    byName: async (prisma, organizationId, text) => idsOf(await prisma.checklist.findMany({ where: { organizationId, title: contains(text) }, select: { id: true }, take: searchLimit })),
  },
  group: {
    byIds: (prisma, organizationId, ids) => prisma.group.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, name: true } }),
    byName: async (prisma, organizationId, text) => idsOf(await prisma.group.findMany({ where: { organizationId, name: contains(text) }, select: { id: true }, take: searchLimit })),
  },
  custom_role: {
    byIds: (prisma, organizationId, ids) => prisma.customRole.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, name: true } }),
  },
  workplace: {
    byIds: (prisma, organizationId, ids) => prisma.workplace.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, name: true } }),
  },
  competency: {
    byIds: (prisma, organizationId, ids) => prisma.competency.findMany({ where: { organizationId, id: { in: ids } }, select: { id: true, name: true } }),
  },
  organization: {
    byIds: (prisma, organizationId, ids) => prisma.organization.findMany({ where: { id: { in: ids.filter((id) => id === organizationId) } }, select: { id: true, name: true } }),
  },
};

/** Names by «type:id»; an object that is gone or has no name of its own is simply not in the map. */
async function auditTargetNames(prisma: PrismaService, organizationId: string, items: ReadonlyArray<{ targetType: string; targetId: string | null }>) {
  const wanted = new Map<string, Set<string>>();
  for (const { targetType, targetId } of items) {
    if (!targetId || !Object.hasOwn(kinds, targetType) || !uuid.test(targetId)) continue;
    wanted.set(targetType, (wanted.get(targetType) ?? new Set()).add(targetId));
  }
  const names = new Map<string, string>();
  await Promise.all([...wanted].map(async ([type, ids]) => {
    for (const row of await kinds[type]!.byIds(prisma, organizationId, [...ids])) names.set(`${type}:${row.id}`, row.name);
  }));
  return names;
}

/** The ids of objects whose name contains the text, for the search «по действию или объекту». */
async function auditTargetsNamed(prisma: PrismaService, organizationId: string, text: string) {
  const found = await Promise.all(Object.values(kinds).map((kind) => kind.byName?.(prisma, organizationId, text) ?? Promise.resolve([])));
  return found.flat();
}

/** What the search box adds to the filter: the text in the record, or an object of that name. */
export async function searchFilter(prisma: PrismaService, organizationId: string, text: string) {
  const named = await auditTargetsNamed(prisma, organizationId, text);
  return { OR: [{ summary: contains(text) }, { action: contains(text) }, ...(named.length ? [{ targetId: { in: named } }] : [])] };
}

type Entry = { actorId: string | null; targetType: string; targetId: string | null };

/** The records of one page with the person who did it and the name of what was changed. */
export async function withPeopleAndNames<T extends Entry>(prisma: PrismaService, organizationId: string, items: T[]) {
  const actorIds = [...new Set(items.map((item) => item.actorId).filter((id): id is string => Boolean(id)))];
  const actors = actorIds.length
    ? await prisma.user.findMany({ where: { id: { in: actorIds }, organizationId }, select: { id: true, firstName: true, lastName: true, email: true } })
    : [];
  const actorById = new Map(actors.map((actor) => [actor.id, actor]));
  const names = await auditTargetNames(prisma, organizationId, items);
  return items.map((item) => ({ ...item, actor: item.actorId ? actorById.get(item.actorId) ?? null : null, targetName: names.get(`${item.targetType}:${item.targetId}`) ?? null }));
}
