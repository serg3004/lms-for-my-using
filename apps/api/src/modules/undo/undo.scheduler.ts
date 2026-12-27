import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { UndoService } from './undo.service.js';

const CHECK_INTERVAL_MS = 5 * 60 * 1_000;

/** The worker process forgets deletions that can no longer be taken back and erases their files. */
@Injectable()
export class UndoPurgeScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(UndoPurgeScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly undo: UndoService) {}

  onApplicationBootstrap(): void {
    if (process.env['BACKGROUND_JOBS_RUN_WORKER'] !== 'true') return;
    void this.run();
    this.timer = setInterval(() => void this.run(), CHECK_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      await this.undo.purgeExpired();
    } catch (error) {
      this.logger.warn('Clearing old deletions failed', error);
    }
  }
}
