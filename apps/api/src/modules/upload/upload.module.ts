import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { RetriedUploadService } from './retried-upload.service.js';
import { UploadService } from './upload.service.js';

@Module({
  imports: [AuthModule],
  providers: [{ provide: UploadService, useClass: RetriedUploadService }],
  exports: [UploadService],
})
export class UploadModule {}
