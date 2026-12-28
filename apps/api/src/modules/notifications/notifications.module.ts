import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { EscalationController } from './escalation.controller.js';
import { EscalationScheduler } from './escalation.scheduler.js';
import { EscalationService } from './escalation.service.js';
import { NoticeDispatchScheduler } from './notice-dispatch.scheduler.js';
import { NotificationTextsController } from './notification-texts.controller.js';
import { NotificationTextsService } from './notification-texts.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [NotificationsController, EscalationController, NotificationTextsController],
  providers: [NotificationsService, NotificationTextsService, EscalationService, EscalationScheduler, NoticeDispatchScheduler],
})
export class NotificationsModule {}
