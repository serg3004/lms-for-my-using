import { Module, type OnModuleInit } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { onPersonJoined } from '../auth/public.js';
import { AssignmentRulesController } from './assignment-rules.controller.js';
import { AssignmentRulesService } from './assignment-rules.service.js';
import { settlePeople } from './settle-people.js';

@Module({
  imports: [AuthModule],
  controllers: [AssignmentRulesController],
  providers: [AssignmentRulesService],
})
export class AssignmentRulesModule implements OnModuleInit {
  onModuleInit() {
    // Stage 28.9: a person who accepts an invitation gets their groups, position courses and rules.
    onPersonJoined((prisma, organizationId, userIds) => settlePeople(prisma, organizationId, userIds, 'join'));
  }
}
