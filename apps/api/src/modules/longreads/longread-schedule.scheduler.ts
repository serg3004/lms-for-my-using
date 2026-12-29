import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { LongreadScheduleService } from './longread-schedule.service.js';

const CHECK_INTERVAL_MS = 60 * 1_000;

/** Stage 28.11: the worker process (`BACKGROUND_JOBS_RUN_WORKER=true`) publishes longreads whose time has come, once a minute. */
@Injectable()
export class LongreadScheduleScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(LongreadScheduleScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly schedule: LongreadScheduleService) {}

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
      const done = await this.schedule.runDue();
      if (done > 0) this.logger.log(`Planned publications: ${done}`);
    } catch (error) {
      this.logger.warn('Planned publications failed', error);
    }
  }
}
