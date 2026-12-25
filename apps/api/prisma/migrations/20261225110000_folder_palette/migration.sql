-- Stage 28.3: the folder window offers 12 colours; checklist and assessment folders accept the new names as well.
ALTER TABLE "assessment_folders" DROP CONSTRAINT "assessment_folders_color_check";
ALTER TABLE "assessment_folders"
    ADD CONSTRAINT "assessment_folders_color_check" CHECK ("color" IN ('purple', 'green', 'blue', 'orange', 'pink', 'gray', 'tangerine', 'red', 'indigo', 'cyan', 'lime', 'slate', 'stone'));
ALTER TABLE "checklist_folders" DROP CONSTRAINT "checklist_folders_color_check";
ALTER TABLE "checklist_folders"
    ADD CONSTRAINT "checklist_folders_color_check" CHECK ("color" IN ('purple', 'green', 'blue', 'orange', 'pink', 'gray', 'tangerine', 'red', 'indigo', 'cyan', 'lime', 'slate', 'stone'));
