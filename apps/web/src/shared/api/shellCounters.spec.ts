import { describe, expect, it } from 'vitest';

import { readShellCounters } from './shellCounters.js';

describe('readShellCounters', () => {
  it('keeps a correct answer', () => {
    const answer = { invitedUsers: 3, overdueAssignments: 2, reviewsPending: 1, storage: { usedBytes: 10, limitBytes: 100 } };
    expect(readShellCounters(answer)).toEqual(answer);
  });

  it('gives zeros for a foreign or empty answer, so the sidebar never breaks', () => {
    const zeros = { invitedUsers: 0, overdueAssignments: 0, reviewsPending: 0, storage: { usedBytes: 0, limitBytes: 0 } };
    expect(readShellCounters({ items: [], total: 0, page: 1, pageSize: 20 })).toEqual(zeros);
    expect(readShellCounters(null)).toEqual(zeros);
    expect(readShellCounters({ invitedUsers: -4, storage: 'x' })).toEqual(zeros);
  });
});
