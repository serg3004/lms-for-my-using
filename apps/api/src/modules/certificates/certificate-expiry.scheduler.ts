import { Injectable, Logger, type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

import { CertificatesService } from './certificates.service.js';

const SWEEP_INTERVAL_MS = 6 * 60 * 60 * 1_000;

/**
 * Stage 27.6: the worker process (the one with `BACKGROUND_JOBS_RUN_WORKER=true`, like the outbox) checks certificate
 * validity every six hours for all organizations. An admin can also run the check from the certificates screen.
 */
@Injectable()
export class CertificateExpiryScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger(CertificateExpiryScheduler.name);
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly certificates: CertificatesService) {}

  onApplicationBootstrap(): void {
    if (process.env['BACKGROUND_JOBS_RUN_WORKER'] !== 'true') return;
    void this.run();
    this.timer = setInterval(() => void this.run(), SWEEP_INTERVAL_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }

  async run(): Promise<void> {
    try {
      const result = await this.certificates.sweepExpiry(null);
      if (result.expired > 0 || result.assignments > 0) this.logger.log(`Certificate check: ${result.expired} expired, ${result.assignments} repeat assignments`);
    } catch (error) {
      this.logger.warn('Certificate check failed', error);
    }
  }
}
