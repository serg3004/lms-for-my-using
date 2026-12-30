import { BadRequestException, Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { MAX_DEPARTMENT_DEPTH, newOperationId, recordOrgStructureEvent } from '../departments/public.js';

const MAX_LINES = 500;

export type StructureLine = { path: string[]; exists: boolean };

/** A department's full path as one key; the separator cannot occur in a typed name. */
const keyOf = (path: string[]) => path.join('\u0000').toLowerCase();
const tidy = (name: string) => name.trim().replace(/\s+/g, ' ');

/** An indented list: a line indented further than the one above is inside it. */
function indentedPaths(rows: { indent: number; name: string }[]): string[][] {
  const stack: { indent: number; name: string }[] = [];
  return rows.map(({ indent, name }) => {
    while (stack.length > 0 && stack.at(-1)!.indent >= indent) stack.pop();
    stack.push({ indent, name: tidy(name.replace(/^[-–•*]\s+/, '')) });
    return stack.map((item) => item.name);
  });
}

/**
 * One department on a line. Levels are shown by indentation (spaces or tabs, as copied from a spreadsheet);
 * a list without indentation may instead divide the levels by « / »: «Магазины / Астана / Касса».
 */
function parseStructureLines(text: string): string[][] {
  const rows = text.split('\n').filter((line) => line.trim()).map((line) => ({ indent: /^\s*/.exec(line)![0].replace(/\t/g, '    ').length, name: line.trim() }));
  const lines = rows.some((row) => row.indent !== rows[0]!.indent)
    ? indentedPaths(rows)
    : rows.map((row) => row.name.split('/').map(tidy).filter(Boolean));
  const paths = new Map<string, string[]>();
  for (const names of lines) {
    // The levels above a line are departments too, and they come first.
    for (let level = 1; level <= names.length; level += 1) {
      const path = names.slice(0, level);
      paths.set(keyOf(path), paths.get(keyOf(path)) ?? path);
    }
  }
  return [...paths.values()].sort((a, b) => a.length - b.length);
}

/** Stage 28.8: «Импорт структуры списком»: shows what would be created, then creates the missing departments. */
@Injectable()
export class OrgLinesService {
  constructor(private readonly prisma: PrismaService) {}

  async run(organizationId: string, actorId: string, text: string, apply: boolean) {
    const paths = parseStructureLines(text);
    if (paths.length > MAX_LINES) throw new BadRequestException(`No more than ${MAX_LINES} departments at once`);
    if (paths.some((path) => path.length > MAX_DEPARTMENT_DEPTH || path.some((name) => name.length > 160))) {
      throw new BadRequestException('A name is too long or the levels are too deep');
    }
    const known = await this.knownDepartments(organizationId);
    const lines: StructureLine[] = paths.map((path) => ({ path, exists: known.has(keyOf(path)) }));
    const missing = lines.filter((line) => !line.exists);
    if (apply && missing.length > 0) await this.create(organizationId, actorId, missing, known);
    return { lines, created: apply ? missing.length : 0 };
  }

  /** Every active department by its full path of names in lower case. */
  private async knownDepartments(organizationId: string): Promise<Map<string, string>> {
    const rows = await this.prisma.department.findMany({ where: { organizationId, status: 'active' }, select: { id: true, parentId: true, name: true } });
    const byId = new Map(rows.map((row) => [row.id, row]));
    const known = new Map<string, string>();
    for (const row of rows) {
      const names: string[] = [];
      for (let at: (typeof rows)[number] | undefined = row; at && names.length <= MAX_DEPARTMENT_DEPTH; at = at.parentId ? byId.get(at.parentId) : undefined) {
        names.unshift(at.name);
      }
      known.set(keyOf(names), row.id);
    }
    return known;
  }

  private async create(organizationId: string, actorId: string, missing: StructureLine[], known: Map<string, string>) {
    await this.prisma.$transaction(async (tx) => {
      const operationId = newOperationId();
      for (const { path } of missing) {
        const parentId = path.length > 1 ? known.get(keyOf(path.slice(0, -1)))! : null;
        const created = await tx.department.create({ data: { organizationId, parentId, name: path.at(-1)! }, select: { id: true } });
        known.set(keyOf(path), created.id);
        await recordOrgStructureEvent(tx, {
          organizationId, actorId, entityType: 'department', entityId: created.id, eventType: 'department.created', operationId, metadata: { from: 'lines' },
        });
      }
    }, { timeout: 30_000 });
  }
}
