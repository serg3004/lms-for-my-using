import { Controller, Get, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { AchievementsService } from './achievements.service.js';
import { LearnerDashboardService } from './learner-dashboard.service.js';

@Controller('learner-dashboard')
@UseGuards(AuthGuard, RolesGuard)
export class LearnerDashboardController {
  constructor(private readonly learnerDashboardService: LearnerDashboardService, private readonly achievements: AchievementsService) {}

  @Get()
  @Roles(...rolePolicies.learnerDashboardRead)
  getLearnerDashboard(@Req() request: AuthenticatedRequest) {
    return this.learnerDashboardService.getLearnerDashboard(request.currentUser!);
  }

  /** The person's own level and badges, counted from their learning; every signed-in role has them. */
  @Get('achievements')
  @Roles(...rolePolicies.lessonsRead)
  getAchievements(@Req() request: AuthenticatedRequest) {
    return this.achievements.mine(request.currentUser!);
  }
}
