// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

import type { ChecklistFolder, ChecklistScoringMode, ChecklistStatus, ChecklistSummary } from '../../shared/api/types.js';
import { ChecklistTable } from './ChecklistTable.js';

vi.mock('../../shared/ChecklistCover.js', () => ({ ChecklistCover: () => null }));

const t = ((key: string, fallback?: string) => fallback ?? key) as never;
const sheet = { id: 's1', title: 'Открытие смены', status: 'published', scoringMode: 'sum_points', items: [], createdAt: '2026-10-02T10:00:00.000Z', folderId: null, assignmentCount: 0 } as unknown as ChecklistSummary;

describe('a checklist card', () => {
  it('opens the checklist in place and keeps an address that works in a new tab', async () => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const host = document.body.appendChild(document.createElement('div'));
    const root = createRoot(host);
    const onEdit = vi.fn();
    await act(async () => root.render(<ChecklistTable view="cards" cover={() => ({ color: 'blue', icon: 'star' }) as never} rows={[sheet]} folders={[]} childFolders={[]} allSheets={[sheet]}
      statusLabels={{ draft: 'd', published: 'p', archived: 'a' } as never} scoringModeLabels={{} as never} onStatusChange={vi.fn()} onEdit={onEdit} onCopy={vi.fn()} onDelete={vi.fn()}
      selectedKeys={new Set()} onSelectionChange={vi.fn()} t={t} />));
    const link = host.querySelector<HTMLAnchorElement>('.course-card__title')!;
    expect(link.getAttribute('href')).toBe('/admin/checklists?checklistId=s1');
    await act(async () => { link.click(); });
    expect(onEdit).toHaveBeenCalledWith(sheet);
    await act(async () => root.unmount());
    host.remove();
  });
});
