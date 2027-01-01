import { Prisma } from '@prisma/client';

import type { PersonTable } from './person-data.js';

type Row = Record<string, unknown>;
type Delegate = { findMany(args: unknown): Promise<Row[]>; deleteMany(args: unknown): Promise<unknown> };

/** The model of a table and the fields behind its columns: the map of personal data speaks in database names. */
function modelOf(table: string) {
  const model = Prisma.dmmf.datamodel.models.find((item) => (item.dbName ?? item.name) === table)!;
  const field = (column: string) => model.fields.find((item) => (item.dbName ?? item.name) === column)!.name;
  return { delegate: model.name.charAt(0).toLowerCase() + model.name.slice(1), field };
}

/** The rows of one table that are about the person, as a model to ask and the condition to ask it with. */
export function aboutPerson(client: object, entry: PersonTable, organizationId: string, userId: string) {
  const { delegate, field } = modelOf(entry.table);
  const where = {
    ...(entry.global ? {} : { [field('organization_id')]: organizationId }),
    OR: entry.columns.map((column) => ({ [field(column)]: userId })),
  };
  return { rows: (client as Record<string, Delegate>)[delegate]!, where };
}
