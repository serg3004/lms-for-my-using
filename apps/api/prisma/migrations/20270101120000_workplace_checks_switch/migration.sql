-- «Модуль включён для этой организации» starts to have an effect. Until now it was stored and did nothing, so workplace
-- checks ran in every organization whatever the value was: all of them start switched on, and an administrator switches
-- the module off deliberately.
ALTER TABLE "checklist_workplace_settings" ALTER COLUMN "module_enabled" SET DEFAULT true;
UPDATE "checklist_workplace_settings" SET "module_enabled" = true WHERE "module_enabled" = false;
