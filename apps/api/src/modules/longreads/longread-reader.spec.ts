import { NotFoundException } from '@nestjs/common';
import { jest } from '@jest/globals';
import { mergeReadingPosition, readerView, readingState, visibleReaderChapters, type ReaderSnapshot } from './longread-reader.js';
import { longreadPositionSchema, longreadReaderQuerySchema, longreadSettingsSchema } from './longreads.schemas.js';
import { validateBlockContent } from './longread-blocks.js';
import { isAnimatedLongreadImage } from './longread-image-animation.js';
const snapshot: ReaderSnapshot = { lessonId: 'lesson', version: 4, schemaVersion: 1, settings: { readingOrder: 'sequential', requiredChapters: 2, tableOfContents: 'expanded', direction: 'rtl', allowCopy: false, allowPrint: false },
  chapters: ['one', 'two', 'three'].map((anchor) => ({ anchor, title: anchor, blocks: [{ type: 'heading', schemaVersion: 1, content: { level: 2, runs: [{ text: anchor }] } }] })),
};
describe('longread reader projection and input boundary', () => {
  it('requires an explicit boolean opt-in for printing', () => {
    expect(longreadSettingsSchema.parse({ allowCopy: true }).allowPrint).toBe(false);
    expect(longreadSettingsSchema.parse({ allowPrint: true, allowCopy: false }).allowPrint).toBe(true);
    expect(longreadSettingsSchema.safeParse({ allowPrint: 'true' }).success).toBe(false);
  });
  it('accepts optional presentation settings and rejects unknown transitions', () => {
    const presentation = { slides: true, chapterTransition: 'fade', chapterReward: true };
    expect(longreadSettingsSchema.parse(presentation)).toMatchObject(presentation);
    expect(longreadSettingsSchema.parse({})).not.toHaveProperty('slides');
    expect(longreadSettingsSchema.safeParse({ chapterTransition: 'spin' }).success).toBe(false);
  });
  it('fails closed on malformed/version-mismatched reading state and bounds the frontier', () => {
    for (const raw of [null, [], { version: 3, maxReached: 2, chapter: 'three' }, { version: 4, maxReached: -1, chapter: 'three' }]) expect(readingState(snapshot, raw)).toMatchObject({ chapter: 'one', maxReached: 0, headingIndex: null });
    expect(readingState(snapshot, { version: 4, maxReached: 200, chapter: 'three', headingIndex: 999 })).toMatchObject({ maxReached: 2, headingIndex: null });
  });
  it('merges offline positions by event time and leaves retries or older device positions unchanged', () => {
    const initial = readingState(snapshot, {});
    const online = mergeReadingPosition(initial, 0, { chapter: 'one', headingIndex: 0 }, 200);
    const stale = mergeReadingPosition(online, 0, { chapter: 'one', scrollFraction: 0.7, occurredAt: 190 }, 900);
    expect(stale).toEqual(online);
    const input = { chapter: 'one', scrollFraction: 0.6, occurredAt: 300 };
    const offline = mergeReadingPosition(online, 0, input, 900);
    expect(readerView(snapshot, offline).navigation).toMatchObject({ headingIndex: null, scrollFraction: 0.6 });
    expect(mergeReadingPosition(offline, 0, input, 950)).toEqual(offline);
    expect(mergeReadingPosition(offline, 0, { chapter: 'one', headingIndex: 0 }, 1000)).not.toHaveProperty('scrollFraction');
  });
  it('omits locked content, allows one next navigation target, and rejects direct jumps', () => {
    const state = readingState(snapshot, {}), view = readerView(snapshot, state);
    expect(view.navigation.allowedAnchors).toEqual(['one', 'two']); expect(view.chapters[1]!.blocks).toEqual([]);
    expect(() => readerView(snapshot, state, 'two')).toThrow(NotFoundException);
    expect(() => readerView(snapshot, state, 'foreign')).toThrow(NotFoundException);
    expect(readerView(snapshot, state, 'three', true).chapters[2]!.blocks).toHaveLength(1);
  });
  it('filters hidden blocks and validates reader metadata instead of client progress', () => {
    expect(visibleReaderChapters([{ ...snapshot.chapters[0]!, blocks: [{ ...snapshot.chapters[0]!.blocks[0]!, hidden: true }] }])[0]!.blocks).toEqual([]);
    expect(longreadPositionSchema.safeParse({ version: 1, chapter: 'one', maxReached: 50 }).success).toBe(false);
    expect(longreadPositionSchema.safeParse({ version: 1, chapter: 'one', headingIndex: 0.5 }).success).toBe(false);
    expect(longreadReaderQuerySchema.safeParse({ chapter: '<script>' }).success).toBe(false);
    expect(validateBlockContent('heading', { level: 2, runs: [{ text: 'Still rendered' }], excludeFromToc: true })).toMatchObject({ ok: true });
    expect(validateBlockContent('heading', { level: 2, runs: [], excludeFromToc: 'yes' }).ok).toBe(false);
  });
});

it('identifies animated WebP, GIF and APNG with bounded header reads', async () => {
  const webp = Buffer.alloc(24);
  webp.write('VP8X', 12);
  const from = (bytes: Buffer) => jest.fn(async (start: number, end: number) => bytes.subarray(start, end + 1));
  const readWebp = from(webp);
  await expect(isAnimatedLongreadImage('image/webp', webp.length, readWebp)).resolves.toBe(false);
  webp[20] = 2;
  await expect(isAnimatedLongreadImage('image/webp', webp.length, readWebp)).resolves.toBe(true);
  await expect(isAnimatedLongreadImage('image/gif', 0, readWebp)).resolves.toBe(true);
  expect(readWebp.mock.calls).toEqual([[12, 20], [12, 20]]);

  const png = Buffer.alloc(5028);
  png.writeUInt32BE(5000, 8);
  png.write('iCCP', 12);
  png.write('IDAT', 5024);
  const readPng = from(png);
  await expect(isAnimatedLongreadImage('image/png', png.length, readPng)).resolves.toBe(false);
  png.write('acTL', 5024);
  await expect(isAnimatedLongreadImage('image/png', png.length, readPng)).resolves.toBe(true);
  expect(readPng.mock.calls).toEqual([[8, 4103], [5020, 5027], [8, 4103], [5020, 5027]]);
});
