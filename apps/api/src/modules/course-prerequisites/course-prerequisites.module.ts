import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { CoursePrerequisitesService } from './course-prerequisites.service.js';

@Module({
  imports: [DatabaseModule],
  providers: [CoursePrerequisitesService],
  exports: [CoursePrerequisitesService],
})
export class CoursePrerequisitesModule {}
