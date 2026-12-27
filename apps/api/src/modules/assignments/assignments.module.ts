import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { AdminNoticesScheduler } from './admin-notices.scheduler.js';
import { AssignmentDueSoonScheduler } from './assignment-due-soon.scheduler.js';
import { AssignmentProgressController } from './assignment-progress.controller.js';
import { AssignmentProgressService } from './assignment-progress.service.js';
import { AssignmentsController } from './assignments.controller.js';
import { AssignmentsService } from './assignments.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [AssignmentsController, AssignmentProgressController],
  providers: [AssignmentsService, AssignmentProgressService, AssignmentDueSoonScheduler, AdminNoticesScheduler],
})
export class AssignmentsModule {}
