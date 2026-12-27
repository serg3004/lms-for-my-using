import { Injectable, Logger, type OnModuleDestroy, type OnModuleInit } from '@nestjs/common';

import { OrgSyncService } from './org-sync.service.js';

const CHECK_INTERVAL_MS = 10 * 60_000;

/** Stage 28.8: the worker process (`BACKGROUND_JOBS_RUN_WORKER=true`) runs the checks of the structure that are due. */
@Injectable()
export class OrgSyncScheduler implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(OrgSyncScheduler.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly sync: OrgSyncService) {}

  onModuleInit(): void {
    if (process.env['BACKGROUND_JOBS_RUN_WORKER'] !== 'true') return;
    this.timer = setInterval(() => void this.run(), CHECK_INTERVAL_MS);
    this.timer.unref?.();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      await this.sync.runDue();
    } catch (error) {
      this.logger.warn('The check of the organization structure failed', error);
    }
  }
}
