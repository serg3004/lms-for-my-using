import { createAssessmentDraft } from '../../shared/api/assessments.js';
import { createChecklist } from '../../shared/api/checklists.js';
import { createCourse } from '../../shared/api/courses.js';
import { createLongread } from '../../shared/api/longreads.js';
import type { ItemKind, NewItem } from '../../shared/api/materialProjects.js';

type Reference = Pick<NewItem, 'refType' | 'refId'>;

const MAKERS: Partial<Record<ItemKind, (organizationId: string, title: string) => Promise<Reference>>> = {
  course: async (organizationId, title) => ({ refType: 'course', refId: (await createCourse({ organizationId, title, slug: `course-${crypto.randomUUID().slice(0, 8)}` })).id }),
  longread: async (_organizationId, title) => ({ refType: 'longread', refId: (await createLongread(title)).id }),
  checklist: async (organizationId, title) => ({ refType: 'checklist', refId: (await createChecklist(organizationId, { title, scoringMode: 'sum_points', passThreshold: 80, requiresReview: false })).id }),
  test: async (organizationId, title) => ({ refType: 'assessment', refId: (await createAssessmentDraft(organizationId, title)).id }),
};

/** Course, longread, checklist and test also become a real draft in the library; the project then holds a link to it. */
export async function referenceFor(kind: ItemKind, organizationId: string, title: string): Promise<Reference> {
  const make = MAKERS[kind];
  return make ? make(organizationId, title) : {};
}
