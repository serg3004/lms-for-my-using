import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CourseAnalyticsService } from './course-analytics.service.js';
import { ProgressReportService } from './progress-report.service.js';
import { ReportLibraryService } from './report-library.service.js';
import { ReportScheduleScheduler } from './report-schedule.scheduler.js';
import { ReportsController } from './reports.controller.js';
import { ReportsService } from './reports.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ReportsController],
  providers: [ReportsService, CourseAnalyticsService, ProgressReportService, ReportLibraryService, ReportScheduleScheduler],
})
export class ReportsModule {}
