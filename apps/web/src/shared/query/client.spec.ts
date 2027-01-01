import { describe, expect, it } from 'vitest';

import { ApiClientError } from '../apiClient.js';
import { dropCachedAnswers, queryClient, queryScope } from './client.js';

const person = { organizationId: 'o1', id: 'u1', roles: ['manager', 'admin'] };

describe('cache of server answers', () => {
  it('keys answers by organization, person and roles', () => {
    expect(queryScope(person)).toBe('o1:u1:admin,manager');
    expect(queryScope({ ...person, organizationId: 'o2' })).not.toBe(queryScope(person));
    expect(queryScope({ ...person, roles: ['learner'] })).not.toBe(queryScope(person));
    expect(queryScope(null)).toBe('');
  });

  it('does not ask again after a refusal and asks once more after a failure', () => {
    const retry = queryClient.getDefaultOptions().queries!.retry as (count: number, error: unknown) => boolean;
    for (const status of [401, 403, 404, 422]) expect(retry(0, new ApiClientError('x', status))).toBe(false);
    expect(retry(0, new ApiClientError('x', 503))).toBe(true);
    expect(retry(0, new TypeError('network'))).toBe(true);
    expect(retry(1, new TypeError('network'))).toBe(false);
  });

  it('forgets everything when asked', () => {
    queryClient.setQueryData([queryScope(person), 'users'], { total: 1 });
    dropCachedAnswers();
    expect(queryClient.getQueryData([queryScope(person), 'users'])).toBeUndefined();
  });
});
