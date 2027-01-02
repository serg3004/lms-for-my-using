import { Injectable } from '@nestjs/common';

import { AssessmentAttemptReportService } from './assessment-attempt-report.service.js';
import { AssessmentExportsService } from './assessment-exports.service.js';
import { AssessmentFeedbackResponsesService } from './assessment-feedback-responses.service.js';
import { AssessmentManualReviewService } from './assessment-manual-review.service.js';
import { AssessmentSurveyReportService } from './assessment-survey-report.service.js';

/** What is done with attempts after they are handed in: checking by hand, reports and exports. */
@Injectable()
export class AssessmentDesk {
  constructor(
    readonly manualReview: AssessmentManualReviewService,
    readonly exports: AssessmentExportsService,
    readonly surveyReport: AssessmentSurveyReportService,
    readonly feedbackResponses: AssessmentFeedbackResponsesService,
    readonly attemptReport: AssessmentAttemptReportService,
  ) {}
}
