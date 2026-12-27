import { Injectable, NotFoundException } from '@nestjs/common';

import { PrismaService } from '../../database/prisma.service.js';
import { rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { ChecklistReviewAccessService } from './checklist-review-access.service.js';
import { saveSelfCheckPlace, selfCheckPlaceRules, sitePhotoRule } from './checklist-self-place.js';
import type { SubmitChecklistLocationCaptureInput } from './checklists.schemas.js';

type User = NonNullable<AuthenticatedRequest['currentUser']>;

/** Who may ask for and record the place of a self-filled check; the rules themselves are in `checklist-self-place.ts`. */
@Injectable()
export class ChecklistSelfPlaceService {
  constructor(private readonly prisma: PrismaService, private readonly reviewAccess: ChecklistReviewAccessService) {}

  async rules(user: User, instanceId: string) {
    // The observer of a session only needs to know whether a photo made on the spot is asked for.
    if (await this.reviewAccess.isAssignedObserver(user, instanceId)) return sitePhotoRule(this.prisma, user.organizationId);
    if (!rolePolicies.checklistItemResultsWrite.some((role) => user.roles.includes(role))) throw new NotFoundException('Checklist instance not found');
    return selfCheckPlaceRules(this.prisma, user.organizationId, instanceId, user.id);
  }

  record(user: User, instanceId: string, input: SubmitChecklistLocationCaptureInput) {
    return saveSelfCheckPlace(this.prisma, user.organizationId, instanceId, user.id, input);
  }
}
