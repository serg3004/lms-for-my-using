import { describe, expect, it } from 'vitest';

import { canAccessPath, protectedPathPrefixes } from './navigationPolicy.js';

describe('navigationPolicy', () => {
  it('keeps every role workspace behind authentication', () => {
    expect(protectedPathPrefixes).toEqual(['/learn', '/admin', '/manager', '/instructor', '/mentor', '/profile', '/w']);
  });

  it('lets every signed-in role open a workplace code', () => {
    expect(canAccessPath('/w/AAAAAAAAAAAAAAAAAAAAAAAA', { roles: ['learner'] })).toBe(true);
  });

  it('allows admins and managers into the admin workspace', () => {
    expect(canAccessPath('/admin/users', { roles: ['admin'] })).toBe(true);
    expect(canAccessPath('/admin/courses', { roles: ['manager'] })).toBe(true);
    expect(canAccessPath('/admin', { roles: ['learner'] })).toBe(false);
  });

  it('28.2–28.5: opens the shared pages to the instructor and the mentor, and keeps the pages of the administrator closed', () => {
    for (const role of ['instructor', 'mentor'] as const) {
      for (const page of ['/admin', '/admin/bi', '/admin/courses', '/admin/users', '/admin/assignments', '/admin/results', '/admin/reviews', '/admin/employee-card', '/admin/team', '/admin/badge']) {
        expect(canAccessPath(page, { roles: [role] })).toBe(true);
      }
      expect(canAccessPath('/admin/users/import', { roles: [role] })).toBe(false);
      expect(canAccessPath('/admin/security', { roles: [role] })).toBe(false);
    }
    expect(canAccessPath('/admin/courses/c1', { roles: ['instructor'] })).toBe(true);
    expect(canAccessPath('/admin/courses/c1', { roles: ['mentor'] })).toBe(false);
    for (const page of ['/admin/users/import', '/admin/departments', '/admin/custom-roles', '/admin/ai']) {
      expect(canAccessPath(page, { roles: ['manager'] })).toBe(false);
    }
    expect(canAccessPath('/admin/groups', { roles: ['manager'] })).toBe(true);
  });

  it('28.14: opens the whole studio to an instructor and the checklists and checks to a mentor', () => {
    for (const page of ['/admin/longreads', '/admin/longreads/l1', '/admin/assessments', '/admin/assessments/new', '/admin/checklists', '/admin/checklists/live']) {
      expect(canAccessPath(page, { roles: ['instructor'] })).toBe(true);
      expect(canAccessPath(page, { roles: ['learner'] })).toBe(false);
    }
    expect(canAccessPath('/admin/checklists', { roles: ['mentor'] })).toBe(true);
    expect(canAccessPath('/admin/checklists/live', { roles: ['mentor'] })).toBe(true);
    expect(canAccessPath('/admin/longreads', { roles: ['mentor'] })).toBe(false);
    expect(canAccessPath('/admin/assessments', { roles: ['mentor'] })).toBe(false);
  });

  it('keeps the longread library and builder from a manager, whom the server refuses them, unless studio use is given', () => {
    expect(canAccessPath('/admin/longreads', { roles: ['manager'] })).toBe(false);
    expect(canAccessPath('/admin/longreads/abc', { roles: ['manager'] })).toBe(false);
    expect(canAccessPath('/admin/longreads/analytics', { roles: ['manager'] })).toBe(true);
    expect(canAccessPath('/admin/longreads', { roles: ['manager', 'instructor'] })).toBe(true);
    expect(canAccessPath('/admin/longreads', { roles: ['manager'], rights: { granted: ['studio.use'], revoked: [] } })).toBe(true);
  });

  it('limits manager and instructor workspaces to their matching roles', () => {
    expect(canAccessPath('/manager/team', { roles: ['manager'] })).toBe(true);
    expect(canAccessPath('/managerial', { roles: ['learner'] })).toBe(true);
    expect(canAccessPath('/manager/team', { roles: ['admin'] })).toBe(false);
    expect(canAccessPath('/instructor/courses', { roles: ['instructor'] })).toBe(true);
    expect(canAccessPath('/instructor/courses', { roles: ['manager'] })).toBe(false);
  });

  it('limits the mentor workspace to the mentor role', () => {
    expect(canAccessPath('/mentor', { roles: ['mentor'] })).toBe(true);
    expect(canAccessPath('/mentor', { roles: ['instructor'] })).toBe(false);
    expect(canAccessPath('/mentoring', { roles: [] })).toBe(true);
  });

  it.each(['admin', 'manager', 'instructor', 'mentor', 'learner'] as const)('admits %s only to the shared conduct routes, without granting instructor authoring', (role) => {
    expect(canAccessPath('/instructor/checklists/sessions', { roles: [role] })).toBe(true);
    expect(canAccessPath('/instructor/checklists/sessions/assigned-session', { roles: [role] })).toBe(true);
    expect(canAccessPath('/instructor/courses/new', { roles: [role] })).toBe(role === 'instructor');
    expect(canAccessPath('/instructor/checklists', { roles: [role] })).toBe(role === 'instructor');
  });

  it('allows authenticated users into learner and public routes', () => {
    expect(canAccessPath('/learn/courses', { roles: ['learner'] })).toBe(true);
    expect(canAccessPath('/login', { roles: [] })).toBe(true);
  });

  it.each([
    ['/admin', ['admin'], true],
    ['/admin/users', ['manager'], true],
    ['/administer', ['learner'], true],
    ['/manager', ['manager'], true],
    ['/manager/team', ['learner'], false],
    ['/instructor', ['instructor'], true],
    ['/instructor/courses', [], false],
    ['/learn', [], true],
    ['/', [], true],
  ] as const)('evaluates %s for roles %j', (path, roles, expected) => {
    expect(canAccessPath(path, { roles: [...roles] })).toBe(expected);
  });

  it('PR 360б: the organization-wide session list and its reports are for the scheduling roles only', () => {
    expect(canAccessPath('/instructor/checklists/sessions/all', { roles: ['instructor'] })).toBe(true);
    expect(canAccessPath('/instructor/checklists/sessions/all/abc', { roles: ['instructor'] })).toBe(true);
    expect(canAccessPath('/instructor/checklists/sessions/all', { roles: ['learner'] })).toBe(false);
    expect(canAccessPath('/instructor/checklists/sessions/all/abc', { roles: ['mentor'] })).toBe(false);
    expect(canAccessPath('/mentor/sessions', { roles: ['mentor'] })).toBe(true);
    expect(canAccessPath('/mentor/sessions/abc', { roles: ['learner'] })).toBe(false);
    // The observer's own conduct routes stay open to every role (PR 352).
    expect(canAccessPath('/instructor/checklists/sessions/abc', { roles: ['learner'] })).toBe(true);
  });
});
