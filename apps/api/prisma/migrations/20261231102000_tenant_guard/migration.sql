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

-- The read-only audit of `admin:tenant-audit`: every foreign key between two tables that carry an organization, and how
-- many rows point at a row of another one. The names come from the catalogue and are quoted by `format`.
CREATE FUNCTION cross_tenant_references() RETURNS TABLE (table_name text, column_names text, target_name text, row_count int) LANGUAGE plpgsql STABLE AS $$
DECLARE
  key record;
  matching text;
BEGIN
  FOR key IN
    SELECT c.conrelid::regclass AS child, c.confrelid::regclass AS parent,
      (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.conkey) WITH ORDINALITY k(attnum, n) JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS own_columns,
      (SELECT array_agg(a.attname::text ORDER BY k.n) FROM unnest(c.confkey) WITH ORDINALITY k(attnum, n) JOIN pg_attribute a ON a.attrelid = c.confrelid AND a.attnum = k.attnum) AS referenced
    FROM pg_constraint c
    WHERE c.contype = 'f' AND c.connamespace = current_schema()::regnamespace
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.conrelid AND a.attname = 'organization_id' AND NOT a.attisdropped)
      AND EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = c.confrelid AND a.attname = 'organization_id' AND NOT a.attisdropped)
    ORDER BY c.conrelid::regclass::text, c.confrelid::regclass::text
  LOOP
    SELECT string_agg(format('c.%I = p.%I', pair.own, pair.other), ' AND ') INTO matching FROM unnest(key.own_columns, key.referenced) AS pair(own, other);
    EXECUTE format('SELECT count(*)::int FROM %s c JOIN %s p ON %s WHERE c.organization_id <> p.organization_id', key.child, key.parent, matching) INTO row_count;
    table_name := key.child::text;
    column_names := array_to_string(key.own_columns, ', ');
    target_name := key.parent::text;
    RETURN NEXT;
  END LOOP;
END;
$$;
