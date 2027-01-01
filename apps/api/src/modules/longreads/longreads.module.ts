import { LongreadExercisesService } from './longread-exercises.service.js';
import { LongreadQuestionBankService } from './longread-question-bank.service.js';
import { CourseMaterialsModule } from '../course-materials/course-materials.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { LongreadFilesService } from './longread-files.service.js';
import { LongreadPicturesService } from './longread-pictures.service.js';
import { LongreadFilesController } from './longread-files.controller.js';
import { LongreadEntityFilesController } from './longread-entity-files.controller.js';
import { LongreadProgressService } from './longread-progress.service.js';
import { LongreadMarksService } from './longread-marks.service.js';
import { LongreadReaderService } from './longread-reader.service.js';
import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { LongreadVersionsService } from './longread-versions.service.js';
import { LongreadAnalyticsService } from './longread-analytics.service.js';
import { LongreadOverviewController } from './longread-overview.controller.js';
import { LongreadOverviewService } from './longread-overview.service.js';
import { LongreadAccessController } from './longread-access.controller.js';
import { LongreadOfflineCheckController } from './longread-offline-check.controller.js';
import { LongreadOfflineCheckService } from './longread-offline-check.service.js';
import { LongreadAccessService } from './longread-access.service.js';
import { LongreadAssignmentsController } from './longread-assignments.controller.js';
import { LongreadAssignmentsService } from './longread-assignments.service.js';
import { BackgroundJobsModule } from '../background-jobs/public.js';
import { LongreadEntityController } from './longread-entity.controller.js';
import { LongreadExchangeController } from './longread-exchange.controller.js';
import { LongreadExchangeService } from './longread-exchange.service.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadTemplatesService } from './longread-templates.service.js';
import { LongreadsController } from './longreads.controller.js';
import { LongreadsService } from './longreads.service.js';

import { LongreadInteractionsController } from './longread-interactions.controller.js';
import { LongreadInteractionsService } from './longread-interactions.service.js';
import { LongreadReactionsController } from './longread-reactions.controller.js';
import { LongreadReactionsService } from './longread-reactions.service.js';
import { LongreadCommentsController } from './longread-comments.controller.js';
import { LongreadCommentsService } from './longread-comments.service.js';
import { LongreadSavedBlocksController } from './longread-saved-blocks.controller.js';
import { LongreadSavedBlocksService } from './longread-saved-blocks.service.js';
import { LongreadScheduleController } from './longread-schedule.controller.js';
import { LongreadScheduleScheduler } from './longread-schedule.scheduler.js';
import { LongreadScheduleService } from './longread-schedule.service.js';
import { ObjectAccessModule } from '../object-access/public.js';
import { ChecklistsModule } from '../checklists/public.js';

@Module({
  imports: [ObjectAccessModule, AuthModule, BackgroundJobsModule, ChecklistsModule, CourseMaterialsModule, UploadModule],
  controllers: [LongreadOverviewController, LongreadInteractionsController, LongreadReactionsController, LongreadCommentsController, LongreadSavedBlocksController, LongreadScheduleController, LongreadsController, LongreadAssignmentsController, LongreadAccessController, LongreadOfflineCheckController, LongreadEntityController, LongreadExchangeController, LongreadEntityFilesController, LongreadFilesController],
  providers: [LongreadOfflineCheckService, LongreadOverviewService, LongreadInteractionsService, LongreadReactionsService, LongreadCommentsService, LongreadSavedBlocksService, LongreadScheduleService, LongreadScheduleScheduler, LongreadAccessService, LongreadAnalyticsService, LongreadAssignmentsService, LongreadEntityService, LongreadTemplatesService, LongreadExchangeService, LongreadExercisesService, LongreadQuestionBankService, LongreadFilesService, LongreadPicturesService, LongreadsService, LongreadVersionsService, LongreadReaderService, LongreadMarksService, LongreadProgressService],
  exports: [LongreadsService],
})
export class LongreadsModule {}
