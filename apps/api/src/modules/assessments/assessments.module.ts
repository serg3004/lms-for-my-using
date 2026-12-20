import { UploadModule } from '../upload/upload.module.js';
import { AssessmentImagesController } from './assessment-images.controller.js';
import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AssessmentsController } from './assessments.controller.js';
import { AssessmentsService } from './assessments.service.js';
import { AssessmentCoEditingService } from './assessment-co-editing.service.js';
import { AssessmentFeedbackService } from './assessment-feedback.service.js';
import { AssessmentFeedbackTemplatesController } from './assessment-feedback-templates.controller.js';

import { BackgroundJobsModule } from '../background-jobs/public.js';
import { StandaloneAssessmentsController } from './standalone-assessments.controller.js';
import { StandaloneAssessmentsService } from './standalone-assessments.service.js';

import { AssessmentFoldersController } from './assessment-folders.controller.js';
import { AssessmentFoldersService } from './assessment-folders.service.js';
import { AssessmentSampleService } from './assessment-sample.service.js';
import { ObjectAccessModule } from '../object-access/public.js';

@Module({
  imports: [ObjectAccessModule, AuthModule, DatabaseModule, BackgroundJobsModule, UploadModule],
  controllers: [AssessmentFeedbackTemplatesController, AssessmentImagesController, AssessmentFoldersController, StandaloneAssessmentsController, AssessmentsController],
  providers: [AssessmentSampleService, AssessmentFoldersService, AssessmentsService, AssessmentCoEditingService, AssessmentFeedbackService, StandaloneAssessmentsService],
  exports: [StandaloneAssessmentsService],
})
export class AssessmentsModule {}
