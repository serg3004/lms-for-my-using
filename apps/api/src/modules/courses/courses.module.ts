import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { CoursePrerequisitesModule } from '../course-prerequisites/public.js';
import { ObjectAccessModule } from '../object-access/public.js';
import { CourseAssignmentStatsService } from './course-assignment-stats.service.js';
import { CoursesController } from './courses.controller.js';
import { CoursesService } from './courses.service.js';

@Module({
  imports: [AuthModule, CoursePrerequisitesModule, ObjectAccessModule],
  controllers: [CoursesController],
  providers: [CoursesService, CourseAssignmentStatsService],
})
export class CoursesModule {}
