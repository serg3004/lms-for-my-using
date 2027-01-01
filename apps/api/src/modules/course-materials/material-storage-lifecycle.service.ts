import { Injectable } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { UploadService } from '../upload/public.js';

export type LifecycleCleanupResult = {
  dryRun: boolean;
  retentionDays: number;
  scanned: number;
  candidates: string[];
  deleted: string[];
};

/** One press deletes at most this many objects, so that a wrong state cannot empty a storage at once. */
const CLEANUP_LIMIT = 500;
const MISSING_SHOWN = 50;
const retentionDays = () => Math.max(Number(process.env['S3_ORPHAN_RETENTION_DAYS'] ?? 30), 1);
const MATERIAL_KEY = /^(?:quarantine\/)?organizations\/[^/]+\/materials\//;

@Injectable()
export class MaterialStorageLifecycleService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly uploads: UploadService,
  ) {}

  async cleanup(options: { dryRun?: boolean; now?: Date } = {}): Promise<LifecycleCleanupResult> {
    const dryRun = options.dryRun ?? true;
    const days = retentionDays();
    const cutoff = (options.now ?? new Date()).getTime() - days * 86_400_000;
    const referencedRows = await this.prisma.courseMaterial.findMany({
      where: { OR: [{ objectKey: { not: null } }, { quarantineKey: { not: null } }] },
      select: { objectKey: true, quarantineKey: true },
    });
    const referenced = new Set(
      referencedRows.flatMap((row) => [row.objectKey, row.quarantineKey]).filter((key): key is string => Boolean(key)),
    );
    const objects = (await Promise.all([
      this.uploads.listObjects('organizations/'),
      this.uploads.listObjects('quarantine/organizations/'),
    ])).flat();
    const candidates = objects
      // Only material files are listed in this table: covers, photos, logos and submissions belong to other records.
      .filter((object) => MATERIAL_KEY.test(object.key) && object.lastModified.getTime() < cutoff && !referenced.has(object.key))
      .map((object) => object.key);

    if (!dryRun) {
      for (const key of candidates) await this.uploads.deleteObject(key);
    }
    return { dryRun, retentionDays: days, scanned: objects.length, candidates, deleted: dryRun ? [] : candidates };
  }

  /**
   * Stage 28.20: compares one organization's records with its objects. Orphans are objects no record names, old enough not
   * to be an upload in progress; missing ones are materials whose file is not in storage. `apply` deletes the orphans only.
   */
  async reconcile(organizationId: string, { apply = false, now = new Date() } = {}) {
    const days = retentionDays();
    const cutoff = now.getTime() - days * 86_400_000;
    const prefix = `organizations/${organizationId}/materials/`;
    // Records first: a file is stored before its record names it, so this order does not report a running upload as missing.
    const rows = await this.prisma.courseMaterial.findMany({
      where: { organizationId, OR: [{ objectKey: { not: null } }, { quarantineKey: { not: null } }] },
      select: { id: true, title: true, objectKey: true, quarantineKey: true, deletedAt: true },
    });
    const objects = (await Promise.all([this.uploads.listObjects(prefix), this.uploads.listObjects(`quarantine/${prefix}`)])).flat();
    const referenced = new Set(rows.flatMap((row) => [row.objectKey, row.quarantineKey]));
    const stored = new Set(objects.map((object) => object.key));
    const orphans = objects.filter((object) => object.lastModified.getTime() < cutoff && !referenced.has(object.key));
    const missing = rows
      .filter((row) => !row.deletedAt && row.objectKey && !stored.has(row.objectKey))
      .map(({ id, title }) => ({ id, title }));

    let deleted = 0;
    if (apply) {
      for (const { key } of orphans.slice(0, CLEANUP_LIMIT)) {
        // A refused deletion is repeated by the job queue; the next comparison shows what is still there.
        await this.uploads.deleteObject(key).then(() => { deleted += 1; }, () => undefined);
      }
    }
    return { retentionDays: days, checked: objects.length, orphans: orphans.length, deleted, missing: missing.slice(0, MISSING_SHOWN), missingCount: missing.length };
  }
}

