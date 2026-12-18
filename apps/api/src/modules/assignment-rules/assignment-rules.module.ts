import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { AssignmentRulesController } from './assignment-rules.controller.js';
import { AssignmentRulesService } from './assignment-rules.service.js';

@Module({
  imports: [AuthModule],
  controllers: [AssignmentRulesController],
  providers: [AssignmentRulesService],
})
export class AssignmentRulesModule {}
