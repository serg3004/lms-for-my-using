import { BadRequestException, Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { MAX_DEPARTMENT_DEPTH, newOperationId, recordOrgStructureEvent } from '../departments/public.js';

const MAX_LINES = 500;

export type StructureLine = { path: string[]; exists: boolean };

/** «Магазины / Астана / Касса» — one department on a line, the levels divided by « / ». */
function parseStructureLines(text: string): string[][] {
  const paths = new Map<string, string[]>();
  for (const line of text.split('\n')) {
    const names = line.split('/').map((name) => name.trim().replace(/\s+/g, ' ')).filter(Boolean);
    // The levels above a line are departments too, and they come first.
    for (let level = 1; level <= names.length; level += 1) {
      const path = names.slice(0, level);
      paths.set(path.join('/').toLowerCase(), paths.get(path.join('/').toLowerCase()) ?? path);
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
    const lines: StructureLine[] = paths.map((path) => ({ path, exists: known.has(path.join('/').toLowerCase()) }));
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
      known.set(names.join('/').toLowerCase(), row.id);
    }
    return known;
  }

  private async create(organizationId: string, actorId: string, missing: StructureLine[], known: Map<string, string>) {
    await this.prisma.$transaction(async (tx) => {
      const operationId = newOperationId();
      for (const { path } of missing) {
        const parentId = path.length > 1 ? known.get(path.slice(0, -1).join('/').toLowerCase())! : null;
        const created = await tx.department.create({ data: { organizationId, parentId, name: path.at(-1)! }, select: { id: true } });
        known.set(path.join('/').toLowerCase(), created.id);
        await recordOrgStructureEvent(tx, {
          organizationId, actorId, entityType: 'department', entityId: created.id, eventType: 'department.created', operationId, metadata: { from: 'lines' },
        });
      }
    }, { timeout: 30_000 });
  }
}
