import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { CoursePrerequisitesModule } from '../course-prerequisites/public.js';
import { ObjectAccessModule } from '../object-access/public.js';
import { UploadModule } from '../upload/upload.module.js';
import { CourseCoverController } from './course-cover.controller.js';
import { CourseCoverService } from './course-cover.service.js';
import { CourseEnrollmentService } from './course-enrollment.service.js';
import { CourseAssignmentStatsService } from './course-assignment-stats.service.js';
import { CoursesController } from './courses.controller.js';
import { CoursesService } from './courses.service.js';

@Module({
  imports: [AuthModule, CoursePrerequisitesModule, ObjectAccessModule, UploadModule],
  controllers: [CoursesController, CourseCoverController],
  providers: [CoursesService, CourseAssignmentStatsService, CourseCoverService, CourseEnrollmentService],
})
export class CoursesModule {}
