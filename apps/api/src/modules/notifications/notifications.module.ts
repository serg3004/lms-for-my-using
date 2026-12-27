import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EscalationController } from './escalation.controller.js';
import { EscalationScheduler } from './escalation.scheduler.js';
import { EscalationService } from './escalation.service.js';
import { NoticeDispatchScheduler } from './notice-dispatch.scheduler.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [NotificationsController, EscalationController],
  providers: [NotificationsService, EscalationService, EscalationScheduler, NoticeDispatchScheduler],
})
export class NotificationsModule {}
