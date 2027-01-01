import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { BackgroundJobsService } from '../background-jobs/public.js';
import { UploadService } from '../upload/public.js';
import { MaterialMalwareScanService, SCAN_RETRY_REASON } from './material-malware-scan.service.js';
import { MaterialMultipartUploadService } from './material-multipart-upload.service.js';

const UPLOAD_UPKEEP_JOB = 'materials.upload-upkeep';
const EVERY_MS = 5 * 60_000;
/** A check with no verdict for this long is asked for again. */
const SILENT_SCAN_MS = 15 * 60_000;
const EXPIRED_BATCH = 200;
const RETRY_BATCH = 50;

/** Stage 28.20: every few minutes, finishes what an upload or a check left behind. */
@Injectable()
export class MaterialUploadUpkeepService implements OnModuleInit {
  private readonly logger = new Logger(MaterialUploadUpkeepService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: BackgroundJobsService,
    private readonly storage: UploadService,
    private readonly scans: MaterialMalwareScanService,
    private readonly multipart: MaterialMultipartUploadService,
  ) {}

  onModuleInit() {
    this.jobs.registerHandler(UPLOAD_UPKEEP_JOB, async () => { await this.run(); });
    this.jobs.registerRecurring(UPLOAD_UPKEEP_JOB, {}, { schedulerId: 'materials-upload-upkeep-v1', everyMs: EVERY_MS, attempts: 3 });
  }

  async run(now = new Date()) {
    const expired = await this.rejectExpired(now);
    const asked = await this.askScannerAgain(now);
    const { count: abandoned } = await this.multipart.cleanupExpired(false, now);
    if (expired || asked || abandoned) this.logger.log({ expired, asked, abandoned }, 'Upload upkeep finished');
    return { expired, asked, abandoned };
  }

  /** An upload or a check that ran out of time can never become available: its object goes and the file says why. */
  private async rejectExpired(now: Date): Promise<number> {
    const waiting = { scanStatus: { in: ['pending' as const, 'scanning' as const] }, scanExpiresAt: { lte: now } };
    const files = await this.prisma.courseMaterial.findMany({ where: waiting, take: EXPIRED_BATCH, select: { id: true, quarantineKey: true } });
    let rejected = 0;
    for (const { id, quarantineKey } of files) {
      try {
        if (quarantineKey) await this.storage.deleteObject(quarantineKey);
      } catch (error) {
        // The row keeps the key, so the next run tries to delete the object again.
        this.logger.warn({ materialId: id }, error instanceof Error ? error.message : String(error));
        continue;
      }
      const { count } = await this.prisma.courseMaterial.updateMany({
        where: { id, ...waiting },
        data: { scanStatus: 'rejected', scanReason: quarantineKey ? 'scan_timeout' : 'upload_failed', quarantineKey: null, scanExpiresAt: null, scannedAt: now },
      });
      rejected += count;
    }
    return rejected;
  }

  private async askScannerAgain(now: Date): Promise<number> {
    const open = { quarantineKey: { not: null }, scanExpiresAt: { gt: now } };
    await this.prisma.courseMaterial.updateMany({
      where: { ...open, scanStatus: 'scanning', updatedAt: { lte: new Date(now.getTime() - SILENT_SCAN_MS) } },
      data: { scanStatus: 'pending', scanReason: SCAN_RETRY_REASON },
    });
    const files = await this.prisma.courseMaterial.findMany({
      where: { ...open, scanStatus: 'pending', scanReason: SCAN_RETRY_REASON },
      orderBy: [{ updatedAt: 'asc' }, { id: 'asc' }], take: RETRY_BATCH, select: { id: true },
    });
    for (const { id } of files) {
      await this.scans.dispatch(id).catch((error: unknown) => this.logger.warn({ materialId: id }, error instanceof Error ? error.message : String(error)));
    }
    return files.length;
  }
}
