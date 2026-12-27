import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR, Reflector } from '@nestjs/core';

import { AuthModule } from '../auth/auth.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { UndoController } from './undo.controller.js';
import { UndoInterceptor } from './undo.interceptor.js';
import { UndoPurgeScheduler } from './undo.scheduler.js';
import { UndoService } from './undo.service.js';

@Module({
  imports: [AuthModule, UploadModule],
  controllers: [UndoController],
  providers: [UndoService, UndoPurgeScheduler, Reflector, { provide: APP_INTERCEPTOR, useClass: UndoInterceptor }],
})
export class UndoModule {}
