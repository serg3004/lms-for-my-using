import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../apiClient.js', () => ({ apiRequest: vi.fn() }));

import { apiRequest } from '../apiClient.js';
import { createProjectItem, listProjectItems, setProjectItemFavorite } from './materialProjects.js';

describe('material projects API', () => {
  beforeEach(() => vi.mocked(apiRequest).mockReset());

  it('asks for a level of folders, and for the whole project when searching', async () => {
    vi.mocked(apiRequest).mockResolvedValue({ items: [], path: [] });
    await listProjectItems('p1', {});
    expect(apiRequest).toHaveBeenLastCalledWith('/material-projects/p1/items', { signal: undefined });
    await listProjectItems('p1', { parentId: 'f1' });
    expect(apiRequest).toHaveBeenLastCalledWith('/material-projects/p1/items?parentId=f1', { signal: undefined });
    await listProjectItems('p1', { parentId: 'f1', search: 'fire' });
    expect(apiRequest).toHaveBeenLastCalledWith('/material-projects/p1/items?search=fire', { signal: undefined });
  });

  it('sends a record with its link to the library', async () => {
    vi.mocked(apiRequest).mockResolvedValue({});
    await createProjectItem('p1', { kind: 'course', title: 'Fire', refType: 'course', refId: 'c1' });
    expect(apiRequest).toHaveBeenCalledWith('/material-projects/p1/items', { method: 'POST', body: JSON.stringify({ kind: 'course', title: 'Fire', refType: 'course', refId: 'c1' }) });
  });

  it('puts and removes a favourite with PUT and DELETE', async () => {
    vi.mocked(apiRequest).mockResolvedValue({});
    await setProjectItemFavorite('p1', 'i1', true);
    expect(apiRequest).toHaveBeenLastCalledWith('/material-projects/p1/items/i1/favorite', { method: 'PUT' });
    await setProjectItemFavorite('p1', 'i1', false);
    expect(apiRequest).toHaveBeenLastCalledWith('/material-projects/p1/items/i1/favorite', { method: 'DELETE' });
  });
});
