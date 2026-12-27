import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { ReportLibraryService } from './report-library.service.js';

const CHECK_INTERVAL_MS = 10 * 60 * 1_000;

/** Stage 27.12: the worker process (`BACKGROUND_JOBS_RUN_WORKER=true`) looks every ten minutes for report timetables whose moment has come. */
@Injectable()
export class ReportScheduleScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(ReportScheduleScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly library: ReportLibraryService) {}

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
      const done = await this.library.runDue();
      if (done > 0) this.logger.log(`Report timetables: ${done} made`);
    } catch (error) {
      this.logger.warn('Report timetables failed', error);
    }
  }
}
