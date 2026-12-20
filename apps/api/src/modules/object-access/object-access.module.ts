import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { ObjectAccessController } from './object-access.controller.js';
import { ObjectAccessGuard, ObjectAccessListInterceptor } from './object-access.guard.js';
import { ObjectAccessService } from './object-access.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [ObjectAccessController],
  providers: [ObjectAccessService, ObjectAccessGuard, ObjectAccessListInterceptor],
  exports: [ObjectAccessService, ObjectAccessGuard, ObjectAccessListInterceptor],
})
export class ObjectAccessModule {}
