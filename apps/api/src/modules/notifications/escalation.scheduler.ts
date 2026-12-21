import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { EscalationService } from './escalation.service.js';

const CHECK_INTERVAL_MS = 10 * 60 * 1_000;

/** Stage 27.17: the worker process (`BACKGROUND_JOBS_RUN_WORKER=true`) applies the escalation rules every ten minutes. */
@Injectable()
export class EscalationScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(EscalationScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly escalation: EscalationService) {}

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
      const result = await this.escalation.runAll();
      if (result.sent > 0) this.logger.log(`Escalations: ${result.sent} sent`);
    } catch (error) {
      this.logger.warn('Escalations failed', error);
    }
  }
}
