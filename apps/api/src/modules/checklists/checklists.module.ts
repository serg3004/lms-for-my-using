import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { ChecklistDeadlineWorker } from './checklist-deadline.worker.js';
import { ChecklistFoldersController } from './checklist-folders.controller.js';
import { ChecklistFoldersService } from './checklist-folders.service.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { ChecklistAnswerSetService } from './checklist-answer-set.service.js';
import { ChecklistScaleService } from './checklist-scale.service.js';
import { ChecklistSessionReminderDelivery } from './checklist-session-reminder-delivery.js';
import { ChecklistSessionReminderWorker } from './checklist-session-reminder.worker.js';
import { ChecklistSessionService } from './checklist-session.service.js';
import { ChecklistWorkplaceSettingsService } from './checklist-workplace-settings.service.js';
import { WorkplaceChecksGuard } from './checklist-workplace-switch.js';
import { ChecklistPublicController } from './checklist-public.controller.js';
import { ChecklistPublicService } from './checklist-public.service.js';
import { ChecklistSelfController } from './checklist-self.controller.js';
import { ChecklistSelfPlaceService } from './checklist-self-place.service.js';
import { ChecklistsController } from './checklists.controller.js';
import { ChecklistsService } from './checklists.service.js';
import { ChecklistTasksController } from './checklist-tasks.controller.js';
import { ChecklistTasksService } from './checklist-tasks.service.js';
import { ChecklistSchedulesController } from './checklist-schedules.controller.js';
import { ChecklistSchedulesService } from './checklist-schedules.service.js';
import { ChecklistScheduleWorker } from './checklist-schedule.worker.js';
import { ObjectAccessModule } from '../object-access/public.js';
import { RemediationRecheckService } from './remediation-recheck.service.js';
@Module({
  imports: [ObjectAccessModule, AuthModule, DatabaseModule, UploadModule],
  controllers: [ChecklistSelfController, ChecklistsController, ChecklistFoldersController, ChecklistPublicController, ChecklistTasksController, ChecklistSchedulesController],
  providers: [
    ChecklistsService,
    ChecklistPublicService,
    ChecklistFoldersService,
    ChecklistReviewAccessService,
    ChecklistSelfPlaceService,
    ChecklistTasksService,
    ChecklistSchedulesService,
    ChecklistScheduleWorker,
    ChecklistWorkplaceSettingsService,
    WorkplaceChecksGuard,
    ChecklistSessionService,
    ChecklistScaleService,
    ChecklistAnswerSetService,
    ChecklistDeadlineWorker,
    ChecklistSessionReminderDelivery,
    ChecklistSessionReminderWorker,
    RemediationRecheckService,
  ],
  exports: [RemediationRecheckService],
})
export class ChecklistsModule {}
