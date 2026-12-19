import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { MaterialProjectsController } from './material-projects.controller.js';
import { MaterialProjectsService } from './material-projects.service.js';

@Module({
  imports: [AuthModule, DatabaseModule],
  controllers: [MaterialProjectsController],
  providers: [MaterialProjectsService],
})
export class MaterialProjectsModule {}
