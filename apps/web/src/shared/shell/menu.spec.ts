import i18n from 'i18next';
import { beforeAll, describe, expect, it } from 'vitest';

import '../../i18n/index.js';
import { activeSidebarItem, matchesPath } from './active.js';
import { buildShellSections, shellAreaForPath, staffAreaOf } from './menu.js';

const SECTION_ORDER = ['Аккаунт', 'Главное', 'Обучение', 'Люди', 'Аналитика', 'Рабочие места', 'Студия', 'Организация', 'Доступ и безопасность', 'Система', 'Помощь'];

beforeAll(async () => { await i18n.changeLanguage('ru'); });

/** The builders of the administrator a role has in its studio. */
const studio: Record<'manager' | 'instructor' | 'mentor', string[]> = {
  manager: [],
  instructor: ['/admin/longreads', '/admin/checklists', '/admin/assessments', '/admin/checklists/live'],
  mentor: ['/admin/checklists', '/admin/checklists/live'],
};

describe('the menu of the common shell', () => {
  it('keeps the section order and names of the reference for the account owner', () => {
    const sections = buildShellSections(i18n.t.bind(i18n), 'admin', { isOwner: true });
    expect(sections.map((section) => section.label)).toEqual(SECTION_ORDER);
  });

  it('hides the «Account» section from a person who does not own the account', () => {
    const sections = buildShellSections(i18n.t.bind(i18n), 'admin', { isOwner: false });
    expect(sections.map((section) => section.label)).toEqual(SECTION_ORDER.slice(1));
  });

  it('ties the red numbers to Users, Assignments and Reviews', () => {
    const items = buildShellSections(i18n.t.bind(i18n), 'admin', { isOwner: false }).flatMap((section) => section.items);
    expect(items.find((item) => item.href === '/admin/users')?.counter).toBe('invitedUsers');
    expect(items.find((item) => item.href === '/admin/assignments')).toMatchObject({ counter: 'overdueAssignments', tone: 'bad' });
    expect(items.find((item) => item.href === '/admin/reviews')?.counter).toBe('reviewsPending');
  });

  it('gives every entry of every role its own href and a label', () => {
    for (const area of ['admin', 'manager', 'instructor', 'mentor'] as const) {
      const items = buildShellSections(i18n.t.bind(i18n), area, { isOwner: true }).flatMap((section) => section.items);
      expect(items.length).toBeGreaterThan(0);
      expect(new Set(items.map((item) => item.href)).size).toBe(items.length);
      expect(items.every((item) => item.label.trim().length > 0 && item.label !== item.href)).toBe(true);
    }
  });

  it('only lists routes of its own area, the shared pages of the staff, the profile and the news', () => {
    const shared = ['/profile', '/admin/whats-new', '/admin', '/admin/bi', '/admin/courses', '/admin/lessons', '/admin/certificates', '/admin/materials', '/admin/material-projects', '/admin/users', '/admin/assignments', '/admin/results', '/admin/reviews', '/admin/employee-card', '/admin/team', '/admin/badge', '/admin/workplaces', '/admin/notifications', '/admin/analytics', '/admin/reports', '/admin/geo-map'];
    for (const area of ['manager', 'instructor', 'mentor'] as const) {
      const items = buildShellSections(i18n.t.bind(i18n), area, { isOwner: false }).flatMap((section) => section.items);
      expect(items.every((item) => item.href.startsWith(`/${area}`) || shared.includes(item.href) || studio[area].includes(item.href))).toBe(true);
    }
  });

  it('gives the studio as the table of rights does: all of it to an instructor, checklists and checks to a mentor', () => {
    const hrefs = (area: 'instructor' | 'mentor') => buildShellSections(i18n.t.bind(i18n), area).find((section) => section.id === 'studio')?.items.map((item) => item.href);
    expect(hrefs('instructor')).toEqual(studio.instructor);
    expect(hrefs('mentor')).toEqual(studio.mentor);
  });

  it('gives a shared page the menu of the person\'s own role', () => {
    expect(staffAreaOf(['admin', 'manager'])).toBe('admin');
    expect(staffAreaOf(['instructor', 'manager'])).toBe('manager');
    expect(staffAreaOf(['mentor'])).toBe('mentor');
    expect(staffAreaOf(undefined)).toBe('admin');
  });

  it('takes the area from the route', () => {
    expect(shellAreaForPath('/admin/users')).toBe('admin');
    expect(shellAreaForPath('/manager/team')).toBe('manager');
    expect(shellAreaForPath('/instructor/courses')).toBe('instructor');
    expect(shellAreaForPath('/mentor/sessions')).toBe('mentor');
  });
});

describe('the active entry', () => {
  const sections = buildShellSections(i18n.t.bind(i18n), 'admin', { isOwner: true });

  it('matches a route and its nested routes only on a path border', () => {
    expect(matchesPath('/admin/users/1', '/admin/users')).toBe(true);
    expect(matchesPath('/admin/users-import', '/admin/users')).toBe(false);
  });

  it('lights the dashboard only on its own route', () => {
    expect(activeSidebarItem(sections, '/admin')?.href).toBe('/admin');
    expect(activeSidebarItem(sections, '/admin/users')?.href).toBe('/admin/users');
  });

  it('lights one entry for a nested page: the one with the longest claim', () => {
    expect(activeSidebarItem(sections, '/admin/checklists/sessions/abc')?.href).toBe('/admin/checklists/live');
    expect(activeSidebarItem(sections, '/admin/users/import')?.href).toBe('/admin/users/import');
    expect(activeSidebarItem(sections, '/admin/nothing-here')).toBeNull();
  });
});
