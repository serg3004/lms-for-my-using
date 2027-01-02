import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AssessmentAttemptsController } from './assessment-attempts.controller.js';
import { AssessmentAttemptsService } from './assessment-attempts.service.js';
import { AssessmentResultsService } from './assessment-results.service.js';

import { AssessmentsModule } from '../assessments/public.js';
import { BackgroundJobsModule } from '../background-jobs/public.js';

import { AssessmentExportsService } from './assessment-exports.service.js';
import { AssessmentSurveyReportService } from './assessment-survey-report.service.js';
import { AssessmentFeedbackResponsesService } from './assessment-feedback-responses.service.js';
import { AssessmentAttemptReportService } from './assessment-attempt-report.service.js';
import { AssessmentManualReviewService } from './assessment-manual-review.service.js';
import { AssessmentAttemptWatchController } from './assessment-attempt-watch.controller.js';
import { AssessmentAttemptWatchService } from './assessment-attempt-watch.service.js';

import { AssessmentDesk } from './assessment-desk.js';

@Module({
  imports: [AuthModule, DatabaseModule, AssessmentsModule, BackgroundJobsModule],
  controllers: [AssessmentAttemptsController, AssessmentAttemptWatchController],
  providers: [AssessmentManualReviewService, AssessmentAttemptsService, AssessmentResultsService, AssessmentExportsService, AssessmentSurveyReportService, AssessmentFeedbackResponsesService, AssessmentAttemptReportService, AssessmentAttemptWatchService, AssessmentDesk],
})
export class AssessmentAttemptsModule {}
