import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { CourseMaterialsModule } from '../course-materials/course-materials.module.js';
import { JobMonitorController } from './job-monitor.controller.js';
import { JobMonitorService } from './job-monitor.service.js';
import { StorageCheckController } from './storage-check.controller.js';

@Module({
  imports: [AuthModule, CourseMaterialsModule],
  controllers: [JobMonitorController, StorageCheckController],
  providers: [JobMonitorService],
})
export class JobMonitorModule {}
