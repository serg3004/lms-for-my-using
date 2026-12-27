import { ConflictException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../../database/prisma.service.js';
import { UploadService } from '../upload/public.js';
import { applySteps, captureRows, stepsBack, type Captured, type RowQuery, type UndoStep } from './undo-rows.js';
import { undoRules, type UndoContext, type UndoRule, type UndoRuleName } from './undo-rules.js';

/** How long a deletion can be taken back; the toast itself shows for a few seconds. */
export const UNDO_WINDOW_MS = 10 * 60 * 1_000;

/** What was read before a deletion, waiting for the deletion to happen. */
export type PendingUndo = {
  before: Captured[];
  added: { query: RowQuery; known: Set<string> }[];
  files: string[];
};

type Payload = { steps: UndoStep[]; files: string[] };

@Injectable()
export class UndoService {
  private readonly logger = new Logger(UndoService.name);

  constructor(private readonly prisma: PrismaService, private readonly upload: UploadService) {}

  /** Reads what the deletion is about to change. Never stops the deletion: without it there is just no «Отменить». */
  async capture(name: UndoRuleName, context: Omit<UndoContext, 'prisma'>): Promise<PendingUndo | null> {
    try {
      const rule: UndoRule = undoRules[name];
      const full = { ...context, prisma: this.prisma };
      const before = await captureRows(this.prisma, await rule.rows(full), rule.hard);
      if (!before.length) return null;
      const added = [];
      for (const query of (await rule.added?.(full)) ?? []) {
        const rows = await captureRows(this.prisma, [query]);
        added.push({ query, known: new Set(rows.map((row) => JSON.stringify(row.key))) });
      }
      const files = rule.files
        ? before.filter((row) => row.model === rule.files!.model).flatMap((row) => rule.files!.columns.map((column) => row.data[column])).filter((key): key is string => typeof key === 'string' && key !== '')
        : [];
      return { before, added, files };
    } catch (error) {
      this.logger.warn(`Nothing kept for «Отменить» (${name})`, error);
      return null;
    }
  }

  /** After the deletion: keeps the way back and returns its id, or null when nothing changed. */
  async keep(pending: PendingUndo, organizationId: string, userId: string): Promise<string | null> {
    try {
      const removals: UndoStep[] = [];
      for (const { query, known } of pending.added) {
        for (const row of await captureRows(this.prisma, [query])) {
          if (!known.has(JSON.stringify(row.key))) removals.push({ op: 'delete', model: row.model, key: row.key });
        }
      }
      // Added rows go first: they may hold the place (a unique key) a returning row needs.
      const steps = [...removals, ...await stepsBack(this.prisma, pending.before)];
      if (!steps.length) return null;
      const payload: Payload = { steps, files: pending.files };
      const entry = await this.prisma.undoEntry.create({
        data: { organizationId, userId, payload: JSON.parse(JSON.stringify(payload)) as Prisma.InputJsonValue },
        select: { id: true },
      });
      return entry.id;
    } catch (error) {
      this.logger.warn('Could not keep the way back of a deletion', error);
      await this.removeFiles(pending.files);
      return null;
    }
  }

  /** Puts the deletion back, once, for the person who made it. */
  async undo(id: string, organizationId: string, userId: string): Promise<void> {
    const where = { id, organizationId, userId, createdAt: { gte: new Date(Date.now() - UNDO_WINDOW_MS) } };
    try {
      await this.prisma.$transaction(async (tx) => {
        const entry = await tx.undoEntry.findFirst({ where, select: { payload: true } });
        const taken = entry ? await tx.undoEntry.deleteMany({ where }) : { count: 0 };
        if (!entry || taken.count === 0) throw new NotFoundException('There is nothing to undo any more');
        await applySteps(tx, (entry.payload as unknown as Payload).steps);
      });
    } catch (error) {
      // The name or the place was taken meanwhile, or what it belonged to is gone too.
      if (error instanceof Prisma.PrismaClientKnownRequestError && ['P2002', 'P2003', 'P2025'].includes(error.code)) {
        throw new ConflictException('This can no longer be put back');
      }
      throw error;
    }
  }

  /** Drops what is too old to take back and erases the files that stayed only for that. */
  async purgeExpired(now = new Date()): Promise<number> {
    const expired = await this.prisma.undoEntry.findMany({
      where: { createdAt: { lt: new Date(now.getTime() - UNDO_WINDOW_MS) } },
      select: { id: true, payload: true },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    for (const entry of expired) {
      if (await this.removeFiles((entry.payload as unknown as Payload).files ?? [])) {
        await this.prisma.undoEntry.deleteMany({ where: { id: entry.id } });
      }
    }
    return expired.length;
  }

  private async removeFiles(files: string[]): Promise<boolean> {
    let done = true;
    for (const key of files) {
      try {
        await this.upload.deleteObject(key);
      } catch (error) {
        done = false;
        this.logger.warn(`Could not erase the stored file ${key}`, error);
      }
    }
    return done;
  }
}
