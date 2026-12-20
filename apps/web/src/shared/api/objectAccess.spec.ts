import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../apiClient.js', () => ({ apiRequest: vi.fn() }));

import { apiRequest } from '../apiClient.js';
import { addObjectComment, listObjectComments, listObjectHistory, setObjectAccess } from './objectAccess.js';

describe('object access API', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());

  it('sends the mode and the people with their level', async () => {
    vi.mocked(apiRequest).mockResolvedValue({});
    await setObjectAccess('course', 'c1', { mode: 'selected', members: [{ userId: 'u1', level: 'view' }] });
    expect(apiRequest).toHaveBeenCalledWith('/object-access/course/c1', { method: 'PUT', body: JSON.stringify({ mode: 'selected', members: [{ userId: 'u1', level: 'view' }] }) });
  });

  it('reads and writes the notes of one object', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [{ id: 'm1' }] });
    expect(await listObjectComments('longread', 'l1')).toEqual([{ id: 'm1' }]);
    expect(apiRequest).toHaveBeenLastCalledWith('/object-comments?targetType=longread&targetId=l1');
    await addObjectComment('longread', 'l1', 'Fix it');
    expect(apiRequest).toHaveBeenLastCalledWith('/object-comments', { method: 'POST', body: JSON.stringify({ targetType: 'longread', targetId: 'l1', body: 'Fix it' }) });
  });

  it('asks for the history page by page', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], total: 0, page: 2, pageSize: 50 });
    await listObjectHistory('department', 'd1', 2);
    expect(apiRequest).toHaveBeenLastCalledWith('/object-history/department/d1?page=2&pageSize=50');
  });
});
