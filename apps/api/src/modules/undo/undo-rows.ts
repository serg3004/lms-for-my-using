import { Prisma } from '@prisma/client';

/** One query over one table: the rows a deletion touches. */
export type RowQuery = { model: Prisma.ModelName; where: Record<string, unknown> };

type Row = Record<string, unknown>;

/** What has to happen to put a deletion back: rows to make again, rows to change back, rows to take away. */
export type UndoStep =
  | { op: 'create'; model: Prisma.ModelName; data: Row }
  | { op: 'update'; model: Prisma.ModelName; key: Row; data: Row }
  | { op: 'delete'; model: Prisma.ModelName; key: Row };

export type Captured = { model: Prisma.ModelName; key: Row; data: Row };

type Delegate = {
  findMany(args: { where: unknown }): Promise<Row[]>;
  createMany(args: { data: Row[] }): Promise<unknown>;
  updateMany(args: { where: unknown; data: Row }): Promise<{ count: number }>;
  deleteMany(args: { where: unknown }): Promise<unknown>;
};

export type RowDb = object;

const models = () => Prisma.dmmf.datamodel.models;

function modelOf(name: string) {
  const model = models().find((entry) => entry.name === name);
  if (!model) throw new Error(`Unknown model ${name}`);
  return model;
}

function delegate(db: RowDb, name: string): Delegate {
  return (db as Record<string, Delegate>)[`${name[0]!.toLowerCase()}${name.slice(1)}`]!;
}

/** The columns that name one row: the id, the compound id, or the first unique set. */
function keyFields(name: string): string[] {
  const model = modelOf(name);
  const id = model.fields.find((field) => field.isId);
  if (id) return [id.name];
  const compound = model.primaryKey?.fields ?? model.uniqueFields[0];
  if (compound?.length) return [...compound];
  const unique = model.fields.find((field) => field.isUnique);
  if (unique) return [unique.name];
  throw new Error(`Model ${name} has no key`);
}

function keyOf(name: string, row: Row): Row {
  return Object.fromEntries(keyFields(name).map((field) => [field, row[field]]));
}

const identity = (model: string, key: Row) => `${model}:${JSON.stringify(key)}`;

/**
 * The tables whose rows disappear or lose their link together with a row of `name` (the database does it by itself,
 * so a hard delete has to remember them too).
 */
function dependents(name: string) {
  return models().flatMap((model) => model.fields
    .filter((field) => field.kind === 'object' && field.type === name && field.relationFromFields?.length)
    .map((field) => ({
      model: model.name as Prisma.ModelName,
      from: [...field.relationFromFields!],
      to: [...field.relationToFields!],
      action: field.relationOnDelete ?? (field.isRequired ? 'Restrict' : 'SetNull'),
    }))
    .filter((link) => link.action === 'Cascade' || link.action === 'SetNull'));
}

/** Reads the rows of the queries, once each, parents before what hangs on them. */
export async function captureRows(db: RowDb, queries: RowQuery[], withDependents = false): Promise<Captured[]> {
  const seen = new Set<string>();
  const captured: Captured[] = [];
  const add = (model: Prisma.ModelName, rows: Row[]) => {
    const fresh: Row[] = [];
    for (const row of rows) {
      const key = keyOf(model, row);
      const id = identity(model, key);
      if (seen.has(id)) continue;
      seen.add(id);
      captured.push({ model, key, data: row });
      fresh.push(row);
    }
    return fresh;
  };

  const queue: { model: Prisma.ModelName; rows: Row[] }[] = [];
  for (const query of queries) queue.push({ model: query.model, rows: add(query.model, await delegate(db, query.model).findMany({ where: query.where })) });

  if (!withDependents) return captured;
  for (let index = 0; index < queue.length; index += 1) {
    const { model, rows } = queue[index]!;
    if (!rows.length) continue;
    for (const link of dependents(model)) {
      const where = { OR: rows.map((row) => Object.fromEntries(link.from.map((field, at) => [field, row[link.to[at]!]]))) };
      const found = add(link.model, await delegate(db, link.model).findMany({ where }));
      // Only what disappears takes further rows with it.
      if (link.action === 'Cascade') queue.push({ model: link.model, rows: found });
    }
  }
  return captured;
}

/** Columns the database or Prisma keeps by itself: putting a deletion back must not rewind them. */
const OWN_COLUMNS = new Set(['updatedAt', 'version']);

const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);

/** Compares the rows as they were with the rows as they are now and says what would put them back. */
export async function stepsBack(db: RowDb, before: Captured[]): Promise<UndoStep[]> {
  const creates: UndoStep[] = [];
  const updates: UndoStep[] = [];
  for (const entry of before) {
    const [now] = await delegate(db, entry.model).findMany({ where: entry.key });
    if (!now) {
      creates.push({ op: 'create', model: entry.model, data: entry.data });
      continue;
    }
    const changed = Object.entries(entry.data).filter(([field, value]) => !OWN_COLUMNS.has(field) && !same(value, now[field]));
    if (changed.length) updates.push({ op: 'update', model: entry.model, key: entry.key, data: Object.fromEntries(changed) });
  }
  return [...creates, ...updates];
}

/** A stored row back in the shape Prisma writes: an empty JSON column is a database NULL, not a JSON value. */
function writable(name: string, row: Row): Row {
  const jsonColumns = new Set(modelOf(name).fields.filter((field) => field.type === 'Json').map((field) => field.name));
  return Object.fromEntries(Object.entries(row).map(([field, value]) => [field, value === null && jsonColumns.has(field) ? Prisma.DbNull : value]));
}

/** Runs the steps; call it inside a transaction so that either everything comes back or nothing does. */
export async function applySteps(db: RowDb, steps: UndoStep[]): Promise<void> {
  for (const step of steps) {
    if (step.op === 'create') await delegate(db, step.model).createMany({ data: [writable(step.model, step.data)] });
    else if (step.op === 'update') await delegate(db, step.model).updateMany({ where: step.key, data: writable(step.model, step.data) });
    else await delegate(db, step.model).deleteMany({ where: step.key });
  }
}
