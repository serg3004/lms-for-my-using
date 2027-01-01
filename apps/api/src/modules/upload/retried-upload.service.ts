import { Injectable, Logger, ServiceUnavailableException, type OnModuleInit } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { BackgroundJobsService, QuarantinedJobError } from '../background-jobs/public.js';
import { outboxOrigin } from '../outbox/public.js';
import { UploadService } from './upload.service.js';

const STORAGE_DELETE_JOB = 'storage.delete-object';
const OWNER = /^(?:quarantine\/)?organizations\/([^/]+)\//;

/**
 * The storage the application works with (stage 28.20): a deletion that fails is not forgotten. It goes through the outbox
 * to the job queue and is repeated there; when every attempt fails it is listed with the other failed background jobs.
 */
@Injectable()
export class RetriedUploadService extends UploadService implements OnModuleInit {
  private readonly deletions = new Logger(RetriedUploadService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: BackgroundJobsService,
  ) {
    super();
  }

  onModuleInit() {
    this.jobs.registerHandler(STORAGE_DELETE_JOB, async ({ data }) => {
      const { key } = data;
      if (typeof key !== 'string') throw new QuarantinedJobError('malformed_payload');
      // A record that still names the object keeps it: its own flow removes it.
      if (await this.isReferenced(key)) return;
      await super.deleteObject(key);
    }, { attempts: 10, backoffMs: 5_000 });
  }

  /** Throws as before, so callers behave as before; the repetition happens beside them. */
  override async deleteObject(key: string): Promise<void> {
    try {
      await super.deleteObject(key);
    } catch (error) {
      // Without configured storage there is nothing that could be repeated.
      if (!(error instanceof ServiceUnavailableException)) await this.repeatLater(key);
      throw error;
    }
  }

  private async repeatLater(key: string): Promise<void> {
    const organizationId = OWNER.exec(key)?.[1];
    try {
      await this.prisma.outboxEvent.create({
        data: { topic: STORAGE_DELETE_JOB, payload: { key, ...(organizationId ? { organizationId } : {}) }, ...outboxOrigin() },
      });
    } catch (error) {
      // The storage reconciliation still finds the object later.
      this.deletions.error('Could not queue a failed storage deletion', error instanceof Error ? error.stack : String(error));
    }
  }

  private async isReferenced(key: string): Promise<boolean> {
    return (await this.prisma.courseMaterial.count({ where: { OR: [{ objectKey: key }, { quarantineKey: key }] } })) > 0;
  }
}
