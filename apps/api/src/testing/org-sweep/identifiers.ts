/** Which kind of record a parameter of an address or a field of a body names. */

const BY_NAME: Record<string, string[]> = {
  user: ['users'], learner: ['users'], observer: ['users'], assignee: ['users'], manager: ['users'], instructor: ['users'],
  mentor: ['users'], reviewer: ['users'], author: ['users'], owner: ['users'], head: ['users'], member: ['users'], actor: ['users'], employee: ['users'],
  // `places`: the saved copies a device asks about, each a lesson or a standalone longread.
  course: ['courses'], lesson: ['lessons'], place: ['lessons'], places: ['lessons'], material: ['course_materials'], file: ['course_materials'], upload: ['multipart_uploads'],
  assessment: ['assessments'], attempt: ['assessment_attempts'], question: ['assessment_questions'], option: ['assessment_answer_options'],
  checklist: ['checklists'], instance: ['checklist_instances'], item: ['checklist_items'], task: ['checklist_tasks'], note: ['checklist_voice_notes'],
  photo: ['checklist_photos'], scale: ['checklist_scales'], session: ['checklist_sessions', 'sessions'], workplace: ['workplaces'],
  longread: ['longreads'], block: ['longread_blocks'], chapter: ['longread_chapters'], comment: ['longread_block_comments', 'object_comments'],
  saved: ['longread_saved_blocks'], document: ['longread_documents'],
  department: ['departments'], position: ['positions'], group: ['groups'], competency: ['competencies'], role: ['custom_roles'],
  rule: ['escalation_rules', 'assignment_rules', 'longread_assignment_rules'], placement: ['assessment_placements', 'longread_placements'],
  template: ['checklist_templates', 'longread_templates', 'assessment_feedback_templates'], feedback: ['assessment_feedback_responses'],
  folder: ['library_folders', 'checklist_folders', 'assessment_folders', 'question_bank_folders'], organization: ['organizations'],
  target: ['users', 'departments', 'groups', 'positions'], object: ['courses', 'longreads', 'assessments', 'checklists'],
  certificate: ['certificates'], assignment: ['assignments', 'longread_assignments', 'assessment_assignments'], report: ['saved_reports', 'report_schedules', 'report_runs'],
  field: ['user_field_definitions'], project: ['material_projects'], notification: ['notifications'], board: ['analytics_boards'],
};

/** The word before `:id` in an address, where it is not the name of the table. */
const BY_SEGMENT: Record<string, string[]> = {
  materials: ['course_materials'], attempts: ['assessment_attempts'], questions: ['assessment_questions'], options: ['assessment_answer_options'],
  'answer-options': ['assessment_answer_options'], items: ['checklist_items'], 'checklist-tasks': ['checklist_tasks'], 'org-structure': ['departments'],
  folders: ['library_folders', 'checklist_folders', 'assessment_folders', 'question_bank_folders'], sessions: ['sessions', 'checklist_sessions'],
  files: ['course_materials'], comments: ['longread_block_comments', 'object_comments'], members: ['users'], rules: ['escalation_rules', 'assignment_rules', 'longread_assignment_rules'],
  templates: ['checklist_templates', 'longread_templates', 'assessment_feedback_templates'], sheets: ['checklists'], instances: ['checklist_instances'],
  'custom-roles': ['custom_roles'], roles: ['custom_roles'], grants: ['object_access'], 'object-access': ['courses', 'longreads', 'assessments', 'checklists'],
  'work-submissions': ['work_submissions', 'lessons'], 'reporting-lines': ['reporting_lines'], passes: ['checklist_instances'], 'voice-notes': ['checklist_voice_notes'],
  'notes': ['checklist_voice_notes'], 'photos': ['checklist_photos'], 'bank': ['question_bank_entries'], 'entries': ['question_bank_entries'],
  'sync': ['org_sync_settings'], 'imports': ['org_structure_import_previews'], 'external-references': ['org_external_references'],
  'memberships': ['memberships', 'users'], 'instructors': ['users'], 'managers': ['users'], 'spaces': ['organizations'], 'account': ['organizations'],
  'standalone': ['assessments'], 'views': ['saved_reports', 'checklist_analytics_filter_sets'], 'reports': ['saved_reports'], 'schedules': ['report_schedules', 'checklist_schedules'],
  'dashboards': ['longread_analytics_dashboards', 'checklist_analytics_dashboard_layouts'], 'assessment-images': ['assessment_questions'], 'bi-tokens': ['bi_access_tokens'],
};

export function tablesOfField(name: string): string[] {
  const word = name.replace(/Ids?$/, '').replace(/^.*(?=[A-Z])/, '').toLowerCase();
  return BY_NAME[word] ?? [];
}

export const isIdentifierField = (name: string) => /(Id|Ids)$/.test(name) || name === 'ids' || name === 'id' || name === 'places';

export function tablesOfParam(path: string, param: string, known: (table: string) => boolean): string[] {
  if (param !== 'id') return tablesOfField(param.endsWith('Id') ? param : `${param}Id`).filter(known);
  const segments = path.split('/').filter(Boolean);
  const at = segments.indexOf(':id');
  // `/object-access/:type/:id`: the word that names the kind stands before the type.
  const before = (segments[at - 1]?.startsWith(':') ? segments[at - 2] : segments[at - 1]) ?? segments[0] ?? '';
  const table = before.replace(/-/g, '_');
  const named = [...(BY_SEGMENT[before] ?? []), ...(known(table) ? [table] : [])].filter(known);
  if (named.length) return [...new Set(named)];
  return tablesOfField(`${before.replace(/s$/, '').replace(/-(\w)/g, (_, letter: string) => letter.toUpperCase())}Id`).filter(known);
}
