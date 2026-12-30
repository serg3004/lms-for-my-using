import type { RefScreen, Role } from './reference.js';

/** Demo users of `learnspace-demo` (apps/api/prisma/mockup-demo-data.json): one for each role; the administrator is the owner of the account. */
export const people: Record<Role, string> = {
  admin: 'aygerim.ahmetova@company.example',
  manager: 'daniyar.serikov@company.example',
  instructor: 'aleksey.petrov@company.example',
  mentor: 'erlan.zhumabaev@company.example',
  learner: 'timur.abdrahmanov@company.example',
};

/**
 * Who looks at a screen. The reference shows the portal screens as the user «Серіков Данияр» (in the demo data the manager Daniyar Serikov) and every
 * other screen as the owner of the account (the administrator).
 */
export const viewRole = (view: RefScreen): Role => {
  const listed = Object.keys(view.roles ?? {});

  return listed.length === 1 && listed[0] === 'learner' ? 'manager' : 'admin';
};
