import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { WorkplacesController } from './workplaces.controller.js';
import { WorkplacesService } from './workplaces.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [WorkplacesController],
  providers: [WorkplacesService],
  exports: [WorkplacesService],
})
export class WorkplacesModule {}
