import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { BackgroundJobsModule } from '../background-jobs/background-jobs.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { WorkplacesModule } from '../workplaces/public.js';
import { AdminHomeService } from './admin-home.service.js';
import { AnalyticsController } from './analytics.controller.js';
import { AnalyticsOverviewService } from './analytics-overview.service.js';
import { AnalyticsService } from './analytics.service.js';
import { ShellCountersService } from './shell-counters.service.js';
import { SystemStatusService } from './system-status.service.js';
import { BiExportService } from './bi-export.service.js';
import { BiPublicController } from './bi-public.controller.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { ProgressReportService } from './progress-report.service.js';
import { ReportLibraryService } from './report-library.service.js';
import { ReportScheduleScheduler } from './report-schedule.scheduler.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';
import { ReportsTools } from './reports-tools.js';

@Module({
  imports: [AuthModule, BackgroundJobsModule, DatabaseModule, UploadModule, WorkplacesModule],
  controllers: [ReportsController, AnalyticsController, BiPublicController],
  providers: [ReportsService, ReportsTools, CourseAnalyticsService, ProgressReportService, ReportLibraryService, ReportScheduleScheduler, AdminHomeService, SystemStatusService, ShellCountersService, BiExportService, AnalyticsOverviewService, AnalyticsService],
  exports: [CourseAnalyticsService],
})
export class ReportsModule {}
