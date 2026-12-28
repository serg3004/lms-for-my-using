import { Injectable } from '@nestjs/common';

import { currentTime } from '../../common/clock.js';
import { expectedAssignee } from '../../common/expected-assignee.js';
import { PrismaService } from '../../database/prisma.service.js';

const GIB = 1024 ** 3;
const DEFAULT_STORAGE_LIMIT_BYTES = 5 * GIB;

/** The space an organization may fill with files (materials, voice notes, photos); the default is 5 GB, `STORAGE_LIMIT_BYTES` changes it. */
export function storageLimitBytes(env: NodeJS.ProcessEnv = process.env): number {
  const parsed = Number(env['STORAGE_LIMIT_BYTES']);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : DEFAULT_STORAGE_LIMIT_BYTES;
}

/**
 * Stage 28.1: the red numbers of the sidebar and the «Storage» strip, in one request instead of one per page.
 * Every number is a plain count of the organization of the person who asks.
 */
@Injectable()
export class ShellCountersService {
  constructor(private readonly prisma: PrismaService) {}

  async counters(organizationId: string) {
    const live = { organizationId, deletedAt: null } as const;
    const [invitedUsers, overdueAssignments, reviewsPending, materials, voiceNotes, photos] = await Promise.all([
      this.prisma.user.count({ where: { ...live, status: 'invited' } }),
      this.prisma.assignment.count({ where: { ...live, status: 'assigned', dueAt: { lt: currentTime() }, AND: [expectedAssignee] } }),
      this.prisma.assessmentAttempt.count({ where: { ...live, status: 'pending_review' } }),
      this.prisma.courseMaterial.aggregate({ where: live, _sum: { sizeBytes: true } }),
      this.prisma.checklistVoiceNote.aggregate({ where: { organizationId }, _sum: { sizeBytes: true } }),
      this.prisma.checklistItemResult.aggregate({ where: { organizationId }, _sum: { photoSizeBytes: true } }),
    ]);
    const usedBytes = (materials._sum.sizeBytes ?? 0) + (voiceNotes._sum.sizeBytes ?? 0) + (photos._sum.photoSizeBytes ?? 0);
    return {
      invitedUsers,
      overdueAssignments,
      reviewsPending,
      storage: { usedBytes, limitBytes: storageLimitBytes() },
    };
  }
}
