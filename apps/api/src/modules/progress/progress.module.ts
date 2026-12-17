import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CoursePrerequisitesModule } from '../course-prerequisites/public.js';
import { ProgressController } from './progress.controller.js';
import { ProgressService } from './progress.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, CoursePrerequisitesModule],
  controllers: [ProgressController],
  providers: [ProgressService],
})
export class ProgressModule {}
