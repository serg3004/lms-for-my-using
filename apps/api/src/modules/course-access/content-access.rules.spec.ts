import { materialOpenToReader, placeOpenToReader, type ContentPlace } from './content-access.rules.js';

// Plan 28.19: the rows of the decision table of ADR_CONTENT_ACCESS.md.
const open: ContentPlace = { courseStatus: 'published', courseDeleted: false, courseClosed: false, lessonStatus: 'published', lessonDeleted: false };

describe('content access decision table', () => {
  it.each<[string, Partial<ContentPlace>, boolean]>([
    ['a published lesson of a published course', {}, true],
    ['an archived course stays readable', { courseStatus: 'archived' }, true],
    ['an archived lesson stays readable', { lessonStatus: 'archived' }, true],
    ['a course itself, without a lesson', { lessonStatus: undefined, lessonDeleted: undefined }, true],
    ['a draft course', { courseStatus: 'draft' }, false],
    ['a draft lesson', { lessonStatus: 'draft' }, false],
    ['a deleted course', { courseDeleted: true }, false],
    ['a deleted lesson', { lessonDeleted: true }, false],
    ['a course narrowed away from the person', { courseClosed: true }, false],
  ])('%s', (_name, change, allowed) => {
    expect(placeOpenToReader({ ...open, ...change })).toBe(allowed);
  });

  const draft: ContentPlace = { ...open, lessonStatus: 'draft' };

  it('reads an attached file when any of its places is open, whatever its folder says', () => {
    expect(materialOpenToReader({ places: [draft, open], folderOpen: false })).toBe(true);
    expect(materialOpenToReader({ places: [draft], folderOpen: true })).toBe(false);
  });

  it('reads a file attached nowhere only through an open folder', () => {
    expect(materialOpenToReader({ places: [], folderOpen: true })).toBe(true);
    expect(materialOpenToReader({ places: [], folderOpen: false })).toBe(false);
  });
});
