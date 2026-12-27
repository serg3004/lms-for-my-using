import { type OnApplicationBootstrap, type OnModuleDestroy } from '@nestjs/common';

/** A job of the worker process (`BACKGROUND_JOBS_RUN_WORKER=true`): runs at the start and then every `intervalMs`. */
export abstract class WorkerLoop implements OnApplicationBootstrap, OnModuleDestroy {
  private timer: NodeJS.Timeout | undefined;

  constructor(private readonly intervalMs: number) {}

  abstract run(now?: Date): Promise<number>;

  onApplicationBootstrap(): void {
    if (process.env['BACKGROUND_JOBS_RUN_WORKER'] !== 'true') return;
    void this.run();
    this.timer = setInterval(() => void this.run(), this.intervalMs);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
