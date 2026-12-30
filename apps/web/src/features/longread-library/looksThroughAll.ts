/** A search or a filter looks through the whole library (a state filter only from the root); otherwise the list is the open folder. */
export function looksThroughAll({ term, courseId, status, openFolderId, tab }: { term: string; courseId: string; status: string; openFolderId: string | null; tab: string }) {
  return term !== '' || courseId !== '' || (status !== '' && !openFolderId) || tab === 'mine' || tab === 'others' || tab === 'archive';
}
