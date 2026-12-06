-- PR 637: a longread can be put into the archive (hidden from the list and from new assignments of the library, kept with its results).
ALTER TABLE "longreads" ADD COLUMN "archived_at" TIMESTAMPTZ;
