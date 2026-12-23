import { jest } from '@jest/globals';

import { ShellCountersService, storageLimitBytes } from './shell-counters.service.js';

describe('storageLimitBytes', () => {
  it('is 5 GB unless STORAGE_LIMIT_BYTES says otherwise', () => {
    expect(storageLimitBytes({})).toBe(5 * 1024 ** 3);
    expect(storageLimitBytes({ STORAGE_LIMIT_BYTES: '1000' })).toBe(1000);
    expect(storageLimitBytes({ STORAGE_LIMIT_BYTES: 'many' })).toBe(5 * 1024 ** 3);
    expect(storageLimitBytes({ STORAGE_LIMIT_BYTES: '-5' })).toBe(5 * 1024 ** 3);
  });
});

describe('ShellCountersService', () => {
  it('counts one organization and adds up the files of three kinds', async () => {
    const prisma = {
      user: { count: jest.fn().mockResolvedValue(6) },
      checklistItemResult: { aggregate: jest.fn().mockResolvedValue({ _sum: { photoSizeBytes: 30 } }) },
      assignment: { count: jest.fn().mockResolvedValue(16) },
      assessmentAttempt: { count: jest.fn().mockResolvedValue(2) },
      courseMaterial: { aggregate: jest.fn().mockResolvedValue({ _sum: { sizeBytes: 1000 } }) },
      checklistVoiceNote: { aggregate: jest.fn().mockResolvedValue({ _sum: { sizeBytes: null } }) },
    };
    const result = await new ShellCountersService(prisma as never).counters('org-1');
    expect(result).toMatchObject({ invitedUsers: 6, overdueAssignments: 16, reviewsPending: 2, storage: { usedBytes: 1030 } });
    expect(prisma.user.count).toHaveBeenCalledWith({ where: { organizationId: 'org-1', deletedAt: null, status: 'invited' } });
    expect(prisma.courseMaterial.aggregate).toHaveBeenCalledWith({ where: { organizationId: 'org-1', deletedAt: null }, _sum: { sizeBytes: true } });
  });
});
