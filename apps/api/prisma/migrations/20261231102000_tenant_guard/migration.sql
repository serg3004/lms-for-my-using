-- Plan 28.17 (V9 007): the database itself refuses a record that joins two organizations on the links that decide
-- who sees what. A trigger, not a composite key: it adds nothing to the model, checks new and changed rows only, and
-- leaves existing data to the read-only audit (`pnpm --filter @lms/api admin:tenant-audit`).
CREATE FUNCTION assert_same_organization() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  referenced uuid := (to_jsonb(NEW) ->> TG_ARGV[0])::uuid;
  owner uuid;
BEGIN
  IF referenced IS NULL THEN RETURN NEW; END IF;
  EXECUTE format('SELECT organization_id FROM %I WHERE id = $1', TG_ARGV[1]) INTO owner USING referenced;
  IF owner IS NOT NULL AND owner <> NEW.organization_id THEN
    RAISE EXCEPTION '% of % belongs to another organization', TG_ARGV[0], TG_TABLE_NAME USING ERRCODE = 'foreign_key_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER memberships_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON memberships
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER assignments_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON assignments
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER assignments_course_same_organization BEFORE INSERT OR UPDATE OF course_id, organization_id ON assignments
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('course_id', 'courses');

CREATE TRIGGER assignments_group_same_organization BEFORE INSERT OR UPDATE OF group_id, organization_id ON assignments
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('group_id', 'groups');

CREATE TRIGGER progress_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON progress
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER progress_course_same_organization BEFORE INSERT OR UPDATE OF course_id, organization_id ON progress
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('course_id', 'courses');

CREATE TRIGGER certificates_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON certificates
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER certificates_course_same_organization BEFORE INSERT OR UPDATE OF course_id, organization_id ON certificates
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('course_id', 'courses');

CREATE TRIGGER assessment_attempts_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON assessment_attempts
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER assessment_attempts_assessment_same_organization BEFORE INSERT OR UPDATE OF assessment_id, organization_id ON assessment_attempts
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('assessment_id', 'assessments');

CREATE TRIGGER checklist_instances_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON checklist_instances
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER checklist_instances_checklist_same_organization BEFORE INSERT OR UPDATE OF checklist_id, organization_id ON checklist_instances
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('checklist_id', 'checklists');

CREATE TRIGGER group_members_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON group_members
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER group_members_group_same_organization BEFORE INSERT OR UPDATE OF group_id, organization_id ON group_members
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('group_id', 'groups');

CREATE TRIGGER department_memberships_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON department_memberships
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER department_memberships_department_same_organization BEFORE INSERT OR UPDATE OF department_id, organization_id ON department_memberships
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('department_id', 'departments');

CREATE TRIGGER user_custom_role_assignments_user_same_organization BEFORE INSERT OR UPDATE OF user_id, organization_id ON user_custom_role_assignments
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('user_id', 'users');

CREATE TRIGGER user_custom_role_assignments_role_same_organization BEFORE INSERT OR UPDATE OF role_id, organization_id ON user_custom_role_assignments
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('role_id', 'custom_roles');

CREATE TRIGGER lessons_course_same_organization BEFORE INSERT OR UPDATE OF course_id, organization_id ON lessons
  FOR EACH ROW EXECUTE FUNCTION assert_same_organization('course_id', 'courses');
