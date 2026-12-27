import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module.js';
import { ReportsModule } from '../reports/public.js';
import { CompetenciesService } from './competencies.service.js';
import { OrgInsightsController } from './competencies.controller.js';
import { OrgDepartmentService } from './org-department.service.js';
import { OrgLinesService } from './org-lines.service.js';
import { OrgOverviewService } from './org-overview.service.js';
import { OrgPositionsController } from './org-positions.controller.js';
import { OrgPositionsService } from './org-positions.service.js';
import { OrgSnapshotsService } from './org-snapshots.service.js';
import { OrgStructureAdminController } from './org-structure-admin.controller.js';
import { OrgStructureAdminService } from './org-structure-admin.service.js';
import { OrgSyncScheduler } from './org-sync.scheduler.js';
import { OrgSyncService } from './org-sync.service.js';
import { OrgTransfersService } from './org-transfers.service.js';
import { OrgWorkspaceController } from './org-workspace.controller.js';

@Module({
  imports: [AuthModule, ReportsModule],
  controllers: [OrgStructureAdminController, OrgInsightsController, OrgWorkspaceController, OrgPositionsController],
  providers: [
    OrgStructureAdminService, CompetenciesService, OrgSnapshotsService, OrgOverviewService, OrgDepartmentService,
    OrgTransfersService, OrgSyncService, OrgSyncScheduler, OrgLinesService, OrgPositionsService,
  ],
})
export class OrgStructureAdminModule {}
