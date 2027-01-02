import { useEffect, useState } from 'react';

import { listAssessments } from '../../shared/api/assessments.js';
import { listChecklists } from '../../shared/api/checklists.js';
import { listCourseSummaries } from '../../shared/api/courses.js';
import { listLongreads } from '../../shared/api/longreads.js';
import { listMaterialLibrary } from '../../shared/api/materialLibrary.js';
import type { RefType } from '../../shared/api/materialProjects.js';

export type LibraryPick = { id: string; title: string; refType: RefType };

/** Every object of the library a project may point at; `failed` when not one section could be read. */
async function readLibrary(): Promise<{ got: LibraryPick[]; failed: boolean }> {
  // A section that is switched off for the organization (longreads) must not hide the others.
  const [courses, materials, tests, checklists, longreads] = await Promise.allSettled([listCourseSummaries({ pageSize: 100 }), listMaterialLibrary(), listAssessments(), listChecklists(), listLongreads({ perPage: 100 })]);
  const got: LibraryPick[] = [
    ...(courses.status === 'fulfilled' ? courses.value.items.map((row): LibraryPick => ({ id: row.id, title: row.title, refType: 'course' })) : []),
    ...(materials.status === 'fulfilled' ? materials.value.filter((row) => row.status === 'active').map((row): LibraryPick => ({ id: row.id, title: row.title, refType: 'material' })) : []),
    ...(tests.status === 'fulfilled' ? tests.value.map((row): LibraryPick => ({ id: row.id, title: row.title, refType: 'assessment' })) : []),
    ...(checklists.status === 'fulfilled' ? checklists.value.map((row): LibraryPick => ({ id: row.id, title: row.title, refType: 'checklist' })) : []),
    ...(longreads.status === 'fulfilled' ? longreads.value.items.map((row): LibraryPick => ({ id: row.id, title: row.title, refType: 'longread' })) : []),
  ];
  return { got, failed: got.length === 0 && [courses, materials, tests, checklists, longreads].every((result) => result.status === 'rejected') };
}

/** Reads the library each time the window opens and forgets the ticks of the last time. */
export function useLibraryPicks(open: boolean) {
  const [rows, setRows] = useState<LibraryPick[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!open) return;
    let alive = true;
    setRows(null); setFailed(false); setChosen(new Set());
    void readLibrary().then((library) => {
      if (!alive) return;
      if (library.failed) setFailed(true);
      setRows(library.got);
    });
    return () => { alive = false; };
  }, [open]);

  return { rows, failed, chosen, setChosen };
}
