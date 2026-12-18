import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { CompetenciesService } from './competencies.service.js';
import { OrgInsightsController } from './competencies.controller.js';
import { OrgSnapshotsService } from './org-snapshots.service.js';
import { OrgStructureAdminController } from './org-structure-admin.controller.js';
import { OrgStructureAdminService } from './org-structure-admin.service.js';

@Module({
  imports: [AuthModule],
  controllers: [OrgStructureAdminController, OrgInsightsController],
  providers: [OrgStructureAdminService, CompetenciesService, OrgSnapshotsService],
})
export class OrgStructureAdminModule {}
