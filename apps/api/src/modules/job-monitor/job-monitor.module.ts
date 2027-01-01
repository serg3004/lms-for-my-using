import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { JobMonitorController } from './job-monitor.controller.js';
import { JobMonitorService } from './job-monitor.service.js';

@Module({
  imports: [AuthModule],
  controllers: [JobMonitorController],
  providers: [JobMonitorService],
})
export class JobMonitorModule {}
