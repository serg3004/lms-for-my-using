// @vitest-environment jsdom
import '../../i18n/index.js';

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../shared/session.js', () => ({ useOptionalSession: vi.fn() }));
vi.mock('../../shared/api/viewAsApi.js', () => ({ closeViewAs: vi.fn() }));

import { closeViewAs } from '../../shared/api/viewAsApi.js';
import { useOptionalSession } from '../../shared/session.js';
import { ViewAsBanner } from './ViewAsBanner.js';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
let container: HTMLDivElement | undefined;
afterEach(() => { container?.remove(); container = undefined; vi.clearAllMocks(); });

async function render() {
  container = document.createElement('div');
  document.body.appendChild(container);
  await act(async () => { createRoot(container!).render(<ViewAsBanner />); });
  return container;
}

describe('ViewAsBanner', () => {
  it('shows nothing in a normal session', async () => {
    vi.mocked(useOptionalSession).mockReturnValue({ currentUser: { firstName: 'Анна', lastName: 'Ким', email: 'a@x.y' } } as never);
    expect((await render()).querySelector('.view-as-banner')).toBeNull();
  });

  it('names the person, says it is read only, and the button closes the view', async () => {
    vi.mocked(useOptionalSession).mockReturnValue({ currentUser: { firstName: 'Анна', lastName: 'Ким', email: 'a@x.y', viewAs: { actorId: 'x', actorName: 'Админ' } } } as never);
    const root = await render();
    expect(root.querySelector('.view-as-banner')?.textContent).toContain('Анна Ким');
    expect(root.querySelector('.view-as-banner')?.textContent).toContain('Только чтение');
    await act(async () => { root.querySelector<HTMLButtonElement>('.view-as-banner button')!.click(); });
    expect(closeViewAs).toHaveBeenCalledTimes(1);
  });
});
