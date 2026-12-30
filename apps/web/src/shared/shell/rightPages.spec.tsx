// @vitest-environment jsdom
import i18n from 'i18next';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { beforeAll, describe, expect, it, vi } from 'vitest';

import '../../i18n/index.js';
import { canAccessPath } from '../../app/navigationPolicy.js';
import { useRights, type RightsHolder } from '../rights.js';
import { buildShellSections } from './menu.js';

const person: { current: (RightsHolder & { id: string }) | null } = { current: null };
vi.mock('../session.js', () => ({ useOptionalSession: () => (person.current ? { currentUser: person.current } : null) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const holder = (role: string, rights?: { granted?: string[]; revoked?: string[] }) =>
  ({ id: 'u1', roles: [role], ...(rights ? { rights: { granted: rights.granted ?? [], revoked: rights.revoked ?? [] } } : {}) }) as Parameters<typeof canAccessPath>[1] & { id: string };

async function rightsFor(user: typeof person.current) {
  person.current = user;
  let seen: ReturnType<typeof useRights> | undefined;
  function Probe() {
    seen = useRights();
    return null;
  }
  const root = createRoot(document.createElement('div'));
  await act(async () => root.render(<Probe />));
  act(() => root.unmount());
  return seen!;
}

const menuLinks = (user: RightsHolder, area: 'admin' | 'manager' | 'instructor') =>
  buildShellSections(i18n.t.bind(i18n), area, { user }).flatMap((section) => section.items.map((item) => item.href));

beforeAll(async () => { await i18n.changeLanguage('ru'); });

describe('rights changed on «Роли и права»', () => {
  it('hides the buttons of a right that was taken away and shows those of a right that was given', async () => {
    const plain = await rightsFor(holder('instructor'));
    expect(plain).toMatchObject({ editCourses: true, deleteCourses: true, managePeople: false });
    expect(plain.archives(false)).toBe(false);

    const changed = await rightsFor(holder('instructor', { revoked: ['course.delete'], granted: ['user.edit', 'user.delete'] }));
    expect(changed).toMatchObject({ editCourses: true, deleteCourses: false, managePeople: true, peopleToolbar: true });
    expect(changed.archives(false)).toBe(true);
  });

  it('takes a page from the menu and closes its address together with the right to see it', () => {
    const user = holder('instructor', { revoked: ['course.view'] });
    expect(menuLinks(holder('instructor'), 'instructor')).toContain('/admin/courses');
    expect(menuLinks(user, 'instructor')).not.toContain('/admin/courses');
    expect(canAccessPath('/admin/courses', user)).toBe(false);
    expect(canAccessPath('/admin/courses/42', user)).toBe(false);
    expect(canAccessPath('/admin/lessons', user)).toBe(true);
  });

  it('closes the builders of longreads and tests together with the right to use the studio, not the checklists', () => {
    const user = holder('instructor', { revoked: ['studio.use'] });
    expect(menuLinks(holder('instructor'), 'instructor')).toContain('/admin/longreads');
    expect(menuLinks(user, 'instructor')).not.toContain('/admin/longreads');
    expect(menuLinks(user, 'instructor')).not.toContain('/admin/assessments');
    expect(menuLinks(user, 'instructor')).toContain('/admin/checklists');
    expect(canAccessPath('/admin/assessments', user)).toBe(false);
    expect(canAccessPath('/admin/checklists', user)).toBe(true);
  });

  it('opens a page to the staff who were given the right, never to a learner', () => {
    const user = holder('mentor', { granted: ['studio.use'] });
    expect(canAccessPath('/admin/longreads', holder('mentor'))).toBe(false);
    expect(canAccessPath('/admin/longreads', user)).toBe(true);
    expect(menuLinks(user, 'instructor')).toContain('/admin/longreads');
    expect(canAccessPath('/admin/longreads', holder('learner', { granted: ['studio.use'] }))).toBe(false);
  });
});
