import '../i18n/index.js';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

const reactMocks = vi.hoisted(() => ({ useEffect: vi.fn(), useState: vi.fn() }));
vi.mock('react', async () => ({ ...(await vi.importActual<typeof import('react')>('react')), ...reactMocks }));
import { MemoryRouter } from 'react-router-dom';
import { ManagerLongreadsPage } from './ManagerLongreadsPage';

afterEach(() => { reactMocks.useEffect.mockReset(); reactMocks.useState.mockReset(); });
const loaded = (data: unknown[]) => reactMocks.useState.mockImplementation((initial: unknown) =>
  [(initial as { status?: string } | null)?.status === 'loading' ? { status: 'loaded', data } : initial, vi.fn()]);

describe('ManagerLongreadsPage (PR 552)', () => {
  it('lists published longreads with an assign button', () => {
    loaded([{ id: 'l1', title: 'Safety rules' }]);
    const html = renderToStaticMarkup(<MemoryRouter><ManagerLongreadsPage /></MemoryRouter>);
    expect(html).toContain('Safety rules'); expect(html).toContain('Назначить'); expect(html).toContain('/manager/longreads/l1/analytics');
  });
  it('shows an empty state', () => {
    loaded([]);
    expect(renderToStaticMarkup(<MemoryRouter><ManagerLongreadsPage /></MemoryRouter>)).toContain('Нет опубликованных лонгридов.');
  });
});
