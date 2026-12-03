// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import { offlineChapter } from './download.js';

const document: LongreadReaderDocument = {
  version: 3, lessonId: 'longread:fixture', schemaVersion: 1, preview: false, feedbackEnabled: true,
  settings: { readingOrder: 'sequential', requiredChapters: 3, tableOfContents: 'off', direction: 'ltr', allowCopy: false },
  navigation: { chapter: 'first', headingIndex: null, allowedAnchors: ['first', 'second'], previousAnchor: null, nextAnchor: 'second' },
  chapters: ['first', 'second', 'locked'].map((anchor) => ({
    anchor, title: anchor, blocks: [{ type: 'paragraph', schemaVersion: 1, content: anchor + '-content' }],
  })),
};

describe('downloaded chapter projection', () => {
  it('stores only the selected open chapter and keeps navigation and measurement local', () => {
    const copy = offlineChapter(document);
    expect(copy.navigation).toMatchObject({ allowedAnchors: ['first'], previousAnchor: null, nextAnchor: null });
    expect(copy.chapters.map((chapter) => chapter.blocks.length)).toEqual([1, 0, 0]);
    expect(copy.feedbackEnabled).toBe(false);
    expect(document.chapters[1]?.blocks).toHaveLength(1);
  });

  it('refuses a locked chapter or an unpublished preview', () => {
    expect(() => offlineChapter({ ...document, navigation: { ...document.navigation, chapter: 'locked' } })).toThrow();
    expect(() => offlineChapter({ ...document, version: null, preview: true })).toThrow();
  });
});
