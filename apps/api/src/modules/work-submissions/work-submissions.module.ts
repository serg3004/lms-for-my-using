import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { WorkSubmissionsController } from './work-submissions.controller.js';
import { WorkSubmissionsService } from './work-submissions.service.js';

@Module({
  imports: [AuthModule, DatabaseModule, UploadModule],
  controllers: [WorkSubmissionsController],
  providers: [WorkSubmissionsService],
})
export class WorkSubmissionsModule {}
