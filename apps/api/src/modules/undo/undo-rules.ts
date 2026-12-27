import type { PrismaService } from '../../database/prisma.service.js';
import type { RowQuery } from './undo-rows.js';

export type UndoContext = {
  prisma: PrismaService;
  /** The organization of the person who deletes. */
  organizationId: string;
  userId: string;
  params: Record<string, string>;
};

export type UndoRule = {
  /** The rows the deletion changes or removes. */
  rows: (context: UndoContext) => RowQuery[] | Promise<RowQuery[]>;
  /** A real DELETE in the database: remember what the database removes or unlinks together with the rows. */
  hard?: boolean;
  /** Rows the deletion adds, to take away again (asked once, before the deletion). */
  added?: (context: UndoContext) => RowQuery[] | Promise<RowQuery[]>;
  /** Columns of the captured rows that name stored files to erase once the deletion can no longer be taken back. */
  files?: { model: string; columns: string[] };
};

/** One row of the organization, found by a route parameter. */
const byId = (model: RowQuery['model'], param = 'id') => ({ organizationId, params }: UndoContext): RowQuery[] => [
  { model, where: { id: params[param], organizationId } },
];

/** A folder and every folder inside it. */
function subtree(rootId: string, folders: { id: string; parentId: string | null }[]): string[] {
  const found = [rootId];
  for (let index = 0; index < found.length; index += 1) {
    for (const folder of folders) if (folder.parentId === found[index]) found.push(folder.id);
  }
  return found;
}

async function checklistFolderIds({ prisma, organizationId, params }: UndoContext) {
  const folders = await prisma.checklistFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true } });
  return subtree(params['id']!, folders);
}

async function departmentPeople({ prisma, organizationId, params }: UndoContext) {
  const rows = await prisma.departmentMembership.findMany({ where: { organizationId, departmentId: params['id'], effectiveTo: null }, select: { userId: true } });
  return [...new Set(rows.map((row) => row.userId))];
}

export const undoRules = {
  lesson: {
    rows: ({ organizationId, params }) => [
      { model: 'Lesson', where: { id: params['id'], organizationId } },
      { model: 'LongreadPlacement', where: { lessonId: params['id'], organizationId } },
      { model: 'Longread', where: { organizationId, placements: { some: { lessonId: params['id'] } } } },
    ],
  },
  course: { rows: byId('Course') },
  courseInstructor: {
    rows: ({ organizationId, params }) => [{ model: 'CourseInstructor', where: { courseId: params['id'], instructorId: params['instructorId'], organizationId } }],
  },
  material: {
    rows: ({ organizationId, params }) => [
      { model: 'CourseMaterial', where: { id: params['id'], organizationId } },
      { model: 'CourseMaterialLink', where: { materialId: params['id'], organizationId } },
    ],
    files: { model: 'CourseMaterial', columns: ['objectKey', 'quarantineKey'] },
  },
  materialConnection: {
    rows: ({ organizationId, params }) => [{ model: 'CourseMaterialLink', where: { courseId: params['courseId'], materialId: params['materialId'], organizationId } }],
  },
  assignment: { rows: byId('Assignment') },
  assignmentRule: { rows: byId('AssignmentRule'), hard: true },
  checklist: { rows: byId('Checklist') },
  checklistItem: { rows: byId('ChecklistItem') },
  checklistItemGroup: {
    rows: ({ organizationId, params }) => [
      { model: 'ChecklistItemGroup', where: { id: params['id'], organizationId } },
      { model: 'ChecklistItem', where: { groupId: params['id'], organizationId } },
    ],
    hard: true,
  },
  checklistScale: { rows: byId('ChecklistScale'), hard: true },
  checklistAnswerSet: { rows: byId('ChecklistAnswerSet'), hard: true },
  checklistTemplate: { rows: byId('ChecklistTemplate') },
  checklistResult: {
    rows: ({ organizationId, params }) => [
      { model: 'ChecklistInstance', where: { id: params['id'], organizationId } },
      { model: 'ChecklistSession', where: { instanceId: params['id'], organizationId } },
    ],
  },
  checklistFolder: {
    rows: async (context) => {
      const ids = await checklistFolderIds(context);
      return [
        { model: 'ChecklistFolder', where: { organizationId: context.organizationId, id: { in: ids } } },
        { model: 'Checklist', where: { organizationId: context.organizationId, folderId: { in: ids }, deletedAt: null } },
      ];
    },
    // Guest passes of the sheets that only stop being published get a «link disabled» mark.
    added: async (context) => {
      const ids = await checklistFolderIds(context);
      const sheets = await context.prisma.checklist.findMany({ where: { organizationId: context.organizationId, folderId: { in: ids }, deletedAt: null }, select: { id: true } });
      return [{ model: 'ChecklistInstanceEvent', where: { eventType: 'guest_link_disabled', instance: { organizationId: context.organizationId, checklistId: { in: sheets.map((sheet) => sheet.id) } } } }];
    },
  },
  checklistSession: {
    rows: ({ organizationId, params }) => [
      { model: 'ChecklistSession', where: { id: params['id'], organizationId } },
      { model: 'ChecklistInstance', where: { organizationId, session: { is: { id: params['id'] } } } },
      { model: 'ChecklistSessionReminder', where: { sessionId: params['id'], organizationId } },
    ],
    added: ({ organizationId, params }) => [
      { model: 'Notification', where: { organizationId, type: 'checklist_session_deleted', data: { path: ['sessionId'], equals: params['id'] } } },
    ],
  },
  libraryFolder: {
    rows: async ({ prisma, organizationId, params }) => {
      const folders = await prisma.libraryFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true } });
      const ids = subtree(params['id']!, folders);
      const filed = { organizationId, folderId: { in: ids } };
      return [
        { model: 'LibraryFolder', where: { organizationId, id: { in: ids } } },
        { model: 'Course', where: filed },
        { model: 'Assignment', where: filed },
        { model: 'CourseMaterial', where: filed },
        { model: 'Longread', where: filed },
        { model: 'Lesson', where: filed },
      ];
    },
  },
  assessmentFolder: {
    rows: async ({ prisma, organizationId, params }) => {
      const folders = await prisma.assessmentFolder.findMany({ where: { organizationId, deletedAt: null }, select: { id: true, parentId: true } });
      const ids = subtree(params['id']!, folders);
      return [
        { model: 'AssessmentFolder', where: { organizationId, id: { in: ids } } },
        { model: 'Assessment', where: { organizationId, folderId: { in: ids } } },
      ];
    },
  },
  assessment: { rows: byId('Assessment') },
  assessmentPlacement: {
    rows: ({ organizationId, params }) => [{ model: 'AssessmentPlacement', where: { id: params['placementId'], assessmentId: params['id'], organizationId } }],
  },
  question: { rows: byId('AssessmentQuestion') },
  answerOption: { rows: byId('AssessmentAnswerOption') },
  feedbackTemplate: { rows: byId('AssessmentFeedbackTemplate') },
  longread: { rows: byId('Longread') },
  longreadTemplate: { rows: byId('LongreadTemplate', 'templateId') },
  longreadPlacement: {
    rows: ({ organizationId, params }) => [
      { model: 'LongreadPlacement', where: { id: params['placementId'], longreadId: params['id'], organizationId } },
      { model: 'Lesson', where: { organizationId, longreadPlacement: { is: { id: params['placementId'] } } } },
    ],
  },
  longreadDashboard: {
    rows: ({ organizationId, userId, params }) => [{ model: 'LongreadAnalyticsDashboard', where: { id: params['id'], organizationId, userId } }],
    hard: true,
  },
  objectComment: { rows: byId('ObjectComment') },
  workplace: { rows: byId('Workplace'), hard: true },
  competency: { rows: byId('Competency'), hard: true },
  orgSnapshot: { rows: byId('OrgStructureSnapshot'), hard: true },
  escalationRule: { rows: byId('EscalationRule'), hard: true },
  savedReport: { rows: byId('SavedReport'), hard: true },
  reportSchedule: { rows: byId('ReportSchedule'), hard: true },
  group: { rows: byId('Group') },
  groupMember: {
    rows: ({ organizationId, params }) => [{ model: 'GroupMember', where: { groupId: params['id'], userId: params['userId'], organizationId } }],
  },
  groupManager: {
    rows: ({ organizationId, params }) => [{ model: 'ManagerGroup', where: { groupId: params['id'], managerId: params['managerId'], organizationId } }],
  },
  materialProject: { rows: byId('MaterialProject') },
  materialProjectItem: {
    rows: ({ organizationId, params }) => [{ model: 'MaterialProjectItem', where: { projectId: params['id'], deletedAt: null, project: { organizationId } } }],
  },
  materialProjectMember: {
    rows: ({ organizationId, params }) => [{ model: 'MaterialProjectMember', where: { projectId: params['id'], userId: params['userId'], project: { organizationId } } }],
    hard: true,
  },
  membership: { rows: byId('Membership'), hard: true },
  customRoleAssignment: {
    rows: ({ organizationId, params }) => [{ model: 'UserCustomRoleAssignment', where: { organizationId, roleId: params['id'], userId: params['userId'] } }],
  },
  // The account owner acts on another space: the handler checks that the space is theirs before anything is kept.
  spaceAdmin: {
    rows: ({ params }) => [{ model: 'Membership', where: { organizationId: params['id'], userId: params['userId'] } }],
    added: ({ params }) => [{ model: 'Membership', where: { organizationId: params['id'], userId: params['userId'] } }],
  },
  inspector: {
    rows: ({ organizationId, params }) => [{ model: 'ExternalInspector', where: { userId: params['userId'], organizationId } }],
  },
  orgExternalReference: { rows: byId('OrgExternalReference'), hard: true },
  userField: {
    rows: ({ organizationId, params }) => [{ model: 'UserFieldDefinition', where: { organizationId, key: params['key'] } }],
    hard: true,
  },
  department: { rows: byId('Department') },
  departmentType: { rows: byId('DepartmentType') },
  departmentTeamMember: { rows: byId('DepartmentTeamMember'), hard: true },
  departmentDissolve: {
    rows: async (context) => {
      const { organizationId, params } = context;
      const here = { organizationId, departmentId: params['id'] };
      const userIds = await departmentPeople(context);
      return [
        { model: 'Department', where: { organizationId, OR: [{ id: params['id'] }, { parentId: params['id'] }] } },
        { model: 'DepartmentMembership', where: { organizationId, userId: { in: userIds }, effectiveTo: null } },
        { model: 'DepartmentManager', where: { ...here, effectiveTo: null } },
        { model: 'Workplace', where: here },
        { model: 'AssignmentRule', where: here },
        { model: 'Assignment', where: here },
      ];
    },
    added: async (context) => [
      { model: 'DepartmentMembership', where: { organizationId: context.organizationId, userId: { in: await departmentPeople(context) }, effectiveTo: null } },
    ],
  },
  positionCourse: { rows: byId('PositionCourse') },
  customRole: { rows: byId('CustomRole') },
  longreadArchive: { rows: byId('Longread') },
  checklistScaleArchive: { rows: byId('ChecklistScale') },
  checklistAnswerSetArchive: { rows: byId('ChecklistAnswerSet') },
} satisfies Record<string, UndoRule>;

export type UndoRuleName = keyof typeof undoRules;
