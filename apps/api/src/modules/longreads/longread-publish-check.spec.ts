import { accessibilityWarnings, checkPublishable, imageDescriptionWarnings, sectionContrastWarnings, type SnapshotChapter } from './longread-publish-check.js';

const paragraph = (text: string, href?: string) => ({ type: 'paragraph', schemaVersion: 1, content: { runs: [{ text, ...(href ? { href } : {}) }] } });
const chapter = (anchor: string, blocks: SnapshotChapter['blocks'], hidden = false): SnapshotChapter => ({ title: anchor, anchor, hidden, blocks });

describe('checkPublishable (PR 382)', () => {
  it('accepts a document with a visible chapter that has content and valid links', () => {
    expect(checkPublishable([chapter('ch-a', [paragraph('hi', '#ch-b')]), chapter('ch-b', [paragraph('x')], true)], {})).toEqual([]);
  });

  it('refuses an empty document, also when only hidden chapters have content', () => {
    expect(checkPublishable([chapter('ch-a', [])], {})[0]).toMatchObject({ code: 'empty_document' });
    expect(checkPublishable([chapter('ch-a', [paragraph('x')], true)], {})[0]).toMatchObject({ code: 'empty_document' });
    expect(checkPublishable([chapter('ch-a', [{ ...paragraph('hidden'), hidden: true }])], {})[0]).toMatchObject({ code: 'empty_document' });
  });

  it('PR 555: a longread graded by a test needs that test in a visible exercise', () => {
    const exercise = (testId: string, hidden = false) => ({ id: '55500000-0000-4000-8000-000000000001', type: 'exercise', schemaVersion: 1, hidden, content: {}, question: { assessment: { id: testId } } }) as unknown as SnapshotChapter['blocks'][number];
    const grading = (assessmentId: string | null) => ({ grading: { mode: 'test' as const, assessmentId } });
    const body = [paragraph('x'), exercise('test-1')];
    expect(checkPublishable([chapter('ch-a', body)], grading('test-1'))).toEqual([]);
    expect(checkPublishable([chapter('ch-a', body)], grading('other'))[0]).toMatchObject({ code: 'grading_test_missing' });
    expect(checkPublishable([chapter('ch-a', body)], grading(null))[0]).toMatchObject({ code: 'grading_test_missing' });
    expect(checkPublishable([chapter('ch-a', [paragraph('x'), exercise('test-1', true)])], grading('test-1'))[0]).toMatchObject({ code: 'grading_test_missing' });
    expect(checkPublishable([chapter('ch-a', [paragraph('x')])], { grading: { mode: 'none', assessmentId: null } })).toEqual([]);
  });

  it('reports unknown and invalid blocks, broken links and impossible required chapters with their place', () => {
    const reasons = checkPublishable(
      [chapter('ch-a', [paragraph('ok'), { type: 'widget', schemaVersion: 1, content: {} }, { type: 'heading', schemaVersion: 1, content: { level: 9, runs: [] } }, paragraph('l', '#gone')])],
      { requiredChapters: 3 },
    );
    expect(reasons.map((r) => [r.code, r.blockIndex])).toEqual([
      ['required_chapters_exceed_visible', undefined],
      ['unknown_block', 1],
      ['invalid_block', 2],
      ['broken_link', 3],
    ]);
  });
});


it('reports visible images and covers without descriptions separately from publication refusals', () => {
  const image = { fileId: '58600000-0000-4000-8000-000000000001', alt: '  ', caption: '', width: 100, align: 'center' as const };
  const block = (content: object, hidden = false) => ({ type: 'image', schemaVersion: 1, content, hidden });
  const chapters: SnapshotChapter[] = [
    chapter('hidden', [block(image)], true),
    { ...chapter('visible', [block(image, true), block({ ...image, decorative: true }), block({ ...image, alt: 'машина' }), block({ ...image, fileId: null }), block(image)]), cover: image },
  ];
  expect(checkPublishable(chapters, {})).toEqual([]);
  expect(imageDescriptionWarnings(chapters, image)).toEqual([
    { code: 'missing_image_description' },
    { code: 'missing_image_description', chapter: 'visible', chapterIndex: 1 },
    { code: 'missing_image_description', chapter: 'visible', chapterIndex: 1, blockIndex: 4 },
  ]);
});

it('judges every picture of a gallery, a before and after block and the steps (PR 594)', () => {
  const file = '59400000-0000-4000-8000-000000000001';
  const make = (type: string, content: object) => ({ type, schemaVersion: 1, content, hidden: false });
  const chapters: SnapshotChapter[] = [chapter('c', [
    make('gallery', { items: [{ fileId: file, alt: 'Насос' }, { fileId: file, alt: '' }] }),
    make('gallery', { items: [{ fileId: file, alt: 'Насос' }, { fileId: file, alt: '', decorative: true }] }),
    make('beforeafter', { before: { fileId: file, alt: 'До' }, after: { fileId: file, alt: '' } }),
    make('stepsimage', { steps: [{ title: 'Шаг', fileId: null }, { title: 'Шаг 2', fileId: file, alt: 'Вентиль' }] }),
    make('stepsimage', { steps: [{ title: 'Шаг', fileId: file, alt: ' ' }] }),
  ])];
  expect(imageDescriptionWarnings(chapters).map((warning) => warning.blockIndex)).toEqual([0, 2, 4]);
});

it('warns about section contrast only where visible text may fail on the lightest image pixel', () => {
  const fileId = '58900000-0000-4000-8000-000000000001';
  const photo = (dim: number, color?: string) => ({
    type: 'section', schemaVersion: 1, content: { background: { kind: 'image', fileId, dim }, blocks: [
      { id: '58900000-0000-4000-8000-000000000002', ...paragraph('Example'), content: { runs: [{ text: 'Example', color }] } },
    ] },
  });
  const chapters = [chapter('intro', [photo(65), photo(0), photo(65, '#777777'), { ...photo(0), hidden: true }]), chapter('hidden', [photo(0)], true)];
  expect(checkPublishable(chapters, {})).toEqual([]);
  expect(sectionContrastWarnings(chapters)).toEqual([1, 2].map((blockIndex) => ({
    code: 'section_contrast', chapter: 'intro', chapterIndex: 0, blockIndex,
  })));
});

it('reports accessibility issues without refusing publication', () => {
  const heading = { type: 'heading', schemaVersion: 1, content: { level: 3, runs: [{ text: 'Subheading' }] } };
  const video = { type: 'video', schemaVersion: 1, content: { source: 'url', url: 'https://example.org/demo.mp4' } };
  const color = { ...paragraph('Low contrast'), content: { runs: [{ text: 'Low contrast', color: '#172033' }] } };
  const chapters = [chapter('intro', [
    { ...heading, hidden: true }, heading, paragraph('click here', 'https://example.org/guide'), color, video,
    { ...video, content: { ...video.content, transcript: { kind: 'text', text: 'A demonstration.' } } },
  ]), chapter('hidden', [video], true)];
  expect(checkPublishable(chapters, {})).toEqual([]);
  expect(accessibilityWarnings(chapters).map(({ code, blockIndex }) => [code, blockIndex])).toEqual([
    ['heading_order', 1], ['link_text', 2], ['text_contrast', 3], ['missing_video_transcript', 4],
  ]);
});
