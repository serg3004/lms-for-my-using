import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { GroupsController } from './groups.controller.js';
import { GroupRemovalService } from './groups.removal.service.js';
import { GroupsService } from './groups.service.js';

@Module({
  imports: [AuthModule],
  controllers: [GroupsController],
  providers: [GroupsService, GroupRemovalService],
})
export class GroupsModule {}
