import { Injectable, OnModuleInit } from '@nestjs/common';

import { BackgroundJobsService } from '../background-jobs/public.js';
import { ChecklistSchedulesService } from './checklist-schedules.service.js';

export const CHECKLIST_SCHEDULE_JOB = 'checklists.run-schedules';

@Injectable()
export class ChecklistScheduleWorker implements OnModuleInit {
  constructor(private readonly schedules: ChecklistSchedulesService, private readonly backgroundJobs: BackgroundJobsService) {}

  onModuleInit() {
    this.backgroundJobs.registerHandler(CHECKLIST_SCHEDULE_JOB, async () => { await this.schedules.runDue(); });
    this.backgroundJobs.registerRecurring(CHECKLIST_SCHEDULE_JOB, {}, { schedulerId: 'checklists-run-schedules-v1', everyMs: 60_000, attempts: 3, backoffMs: 1_000 });
  }
}
