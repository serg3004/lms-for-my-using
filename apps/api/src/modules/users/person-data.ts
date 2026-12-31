/**
 * Plan 28.17 (V9 035): the map of what the database keeps about a person and what happens to it. Every column that
 * names a person stands in one of the two lists; a test fails when a new table is not classified.
 */
export type PersonTable = {
  table: string;
  columns: string[];
  /** Removed at anonymisation: sign-in, devices, contacts, habits. The rest is a learning or work record and stays. */
  erase?: true;
  /** The table has no organization column; the person's identifier, which belongs to one organization, is the filter. */
  global?: true;
};

const keep = (table: string, ...columns: string[]): PersonTable => ({ table, columns: columns.length ? columns : ['user_id'] });
const erase = (table: string, ...columns: string[]): PersonTable => ({ ...keep(table, ...columns), erase: true });

/** Records about the person: given out on export. */
export const PERSON_DATA: PersonTable[] = [
  erase('password_reset_tokens'), erase('password_history'), erase('user_invitations'), erase('user_telegram_links'), erase('telegram_link_codes'),
  erase('message_deliveries'), erase('sessions'), { ...erase('qr_login_requests'), global: true }, erase('login_attempts'), erase('user_two_factors'),
  erase('login_events'), erase('user_field_values'), erase('notifications'), erase('notification_preferences'), erase('user_badges'), erase('badge_scan_logs'),
  erase('assessment_editor_presence'), erase('ai_request_logs'), erase('undo_entries'), erase('analytics_boards'), erase('assessment_analytics_layouts'),
  erase('longread_analytics_dashboards'), erase('longread_reader_marks'), erase('longread_link_access'), { ...erase('material_project_favorites'), global: true },
  erase('checklist_voice_notes', 'created_by'),
  keep('group_members'), keep('manager_groups', 'manager_id'), keep('department_memberships'), keep('department_managers'), keep('department_team_members'),
  keep('reporting_lines', 'employee_id', 'manager_id'), keep('course_instructors', 'instructor_id'), keep('assignments'), keep('progress'),
  keep('assessment_assignments'), keep('assessment_attempts'), keep('assessment_attempt_grants'), keep('certificates'), keep('checklist_instances'),
  keep('checklist_instance_events', 'actor_user_id'), keep('checklist_tasks', 'assignee_id'), keep('checklist_sessions', 'observer_id'),
  keep('checklist_session_events', 'actor_user_id'), keep('checklist_location_captures', 'captured_by'), keep('checklist_instance_locations', 'captured_by'),
  keep('memberships'), keep('user_custom_role_assignments'), keep('audit_logs', 'actor_id'), keep('work_submissions'), keep('longread_assignments'),
  { ...keep('longread_assignment_rule_runs'), global: true }, keep('longread_readings'), keep('longread_progress_resets'), keep('external_inspectors'),
  keep('assessment_feedback_responses'), { ...keep('longread_chapter_feedback'), global: true }, { ...keep('longread_reactions'), global: true }, keep('longread_block_comments', 'author_id'),
  { ...keep('assignment_rule_grants'), global: true }, keep('assignment_rule_runs'), keep('report_runs'), { ...keep('material_project_members'), global: true }, { ...keep('object_access_members'), global: true },
  keep('object_comments', 'author_id'), keep('escalation_logs', 'recipient_id'), keep('course_ratings'), keep('lesson_questions'), keep('remediations'),
];

/** Who made or changed something that belongs to the organization: the record stays and shows the anonymous name. */
export const AUTHORSHIP: Record<string, string[]> = {
  user_invitations: ['created_by_id'], telegram_link_codes: ['created_by_id'], message_deliveries: ['created_by_id'], org_structure_events: ['actor_id'],
  org_structure_import_previews: ['actor_id'], course_material_links: ['created_by'], assessments: ['created_by'], assessment_folders: ['created_by'],
  library_folders: ['created_by'], assessment_attempt_answers: ['reviewed_by'], checklists: ['created_by', 'public_access_changed_by', 'task_assignee_id'], checklist_folders: ['created_by'],
  checklist_instances: ['assigned_by', 'reviewer_id', 'review_assigned_by', 'result_deleted_by'], checklist_item_results: ['reviewed_by'], checklist_tasks: ['created_by_id', 'reviewed_by_id'],
  checklist_schedules: ['created_by_id'], checklist_score_revisions: ['actor_user_id'], checklist_templates: ['created_by'], checklist_scales: ['created_by'],
  checklist_answer_sets: ['created_by'], memberships: ['assigned_by'], custom_roles: ['created_by'], user_custom_role_assignments: ['assigned_by'],
  material_file_deletion_audits: ['actor_id'], longreads: ['created_by'], longread_assignment_rules: ['created_by'], longread_revisions: ['created_by_id'],
  external_inspectors: ['created_by_id'], assessment_feedback_templates: ['created_by'], longread_saved_blocks: ['author_id'], longread_templates: ['created_by'],
  org_structure_snapshots: ['created_by_id'], assignment_rules: ['created_by'], saved_reports: ['owner_id'], report_schedules: ['owner_id'],
  bi_access_tokens: ['created_by_id'], material_projects: ['created_by_id'], material_project_items: ['created_by_id', 'deleted_by_id'], assessment_attempt_grants: ['granted_by'],
  escalation_rules: ['created_by_id'], workplaces: ['created_by_id'],
  lesson_questions: ['answered_by_id'], longread_documents: ['publish_by_id'], longread_progress_resets: ['reset_by'], object_access: ['updated_by_id'],
  organization_ai_settings: ['consent_by'], user_badges: ['issued_by_id', 'revoked_by_id'], work_submissions: ['reviewed_by_id'],
};
