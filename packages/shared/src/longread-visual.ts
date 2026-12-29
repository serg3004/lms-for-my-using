import { z } from 'zod';
import { richTextSchema } from './rich-text.js';
import { chartContentSchema, diagramContentSchema, iconCardsContentSchema, panoramaContentSchema, artworkContentSchema, type LongreadArtwork, type LongreadChart, type LongreadDiagram, type LongreadIconCards, type LongreadPanorama } from './longread-graphics.js';
export * from './longread-graphics.js';
import { scenarioContentSchema, type LongreadScenario } from './longread-scenario.js';
export * from './longread-scenario.js';

/**
 * PR 556: new longread blocks (marked image, text on image, timeline, flash cards, link preview, dialogue).
 * Every payload is data (text, numbers, ids), never HTML; the reader renders it by allowlist.
 */

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Colour must be #RRGGBB');
const fileId = z.guid().nullable().default(null);
const plain = (min: number, max: number) => z.string().trim().min(min).max(max);

/** A public HTTPS address without credentials, a port or a local-looking host name; null when it is not one. */
export function canonicalHttpsUrl(raw: string): string | null {
  if (raw.length > 2048 || /[\s<>\\]/.test(raw)) return null;
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    if (!/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i.test(host) || /\.(?:localhost|local|internal|test|invalid|lan|home|corp)$/i.test(host)) return null;
    url.hash = ''; return url.href;
  } catch { return null; }
}
const httpsUrl = z.string().refine((raw) => canonicalHttpsUrl(raw) !== null, 'Use a public HTTPS address').transform((raw) => canonicalHttpsUrl(raw)!);

export const MARKER_ICONS = ['info', 'warning', 'check', 'star', 'question'] as const;
export const MAX_MARKERS = 30;
export const markedImageContentSchema = z.object({
  fileId, alt: z.string().max(2000).default(''), caption: richTextSchema(2000).default(''),
  markers: z.array(z.object({
    id: z.guid(),
    /** Position as a percentage of the picture, so it survives any display size. */
    x: z.number().min(0).max(100), y: z.number().min(0).max(100),
    label: plain(1, 100), text: richTextSchema(1000).default(''),
    color: hexColor.default('#2563EB'), icon: z.enum(MARKER_ICONS).default('info'),
  }).strict()).max(MAX_MARKERS).default([]),
}).strict().superRefine((value, context) => {
  if (new Set(value.markers.map((marker) => marker.id)).size !== value.markers.length) context.addIssue({ code: 'custom', path: ['markers'], message: 'Marker ids must be unique' });
});

export const TEXT_POSITIONS = ['top', 'center', 'bottom'] as const;
export const IMAGE_TEXT_HEIGHTS = ['small', 'medium', 'large'] as const;
export const imageTextContentSchema = z.object({
  fileId, alt: z.string().max(2000).default(''),
  title: z.string().trim().max(200).default(''), body: richTextSchema(4000).default(''),
  items: z.array(plain(1, 300)).max(10).default([]),
  position: z.enum(TEXT_POSITIONS).default('center'),
  textColor: z.enum(['light', 'dark']).default('light'),
  /** Darkening (light text) or lightening (dark text) of the picture under the text, 0–80 %. */
  shade: z.number().int().min(0).max(80).default(40),
  height: z.enum(IMAGE_TEXT_HEIGHTS).default('medium'),
}).strict();

export const MAX_TIMELINE_EVENTS = 30;
export const timelineContentSchema = z.object({
  orientation: z.enum(['vertical', 'horizontal']).default('vertical'),
  events: z.array(z.object({ id: z.guid(), label: plain(1, 60), title: plain(1, 150), text: richTextSchema(1000).default('') }).strict()).min(1).max(MAX_TIMELINE_EVENTS),
}).strict().superRefine((value, context) => {
  if (new Set(value.events.map((event) => event.id)).size !== value.events.length) context.addIssue({ code: 'custom', path: ['events'], message: 'Event ids must be unique' });
});

export const MAX_FLASHCARDS = 20;
export const flashcardsContentSchema = z.object({
  perRow: z.number().int().min(1).max(5).default(3),
  cards: z.array(z.object({ id: z.guid(), front: plain(1, 300), back: plain(1, 600) }).strict()).min(1).max(MAX_FLASHCARDS),
}).strict().superRefine((value, context) => {
  if (new Set(value.cards.map((card) => card.id)).size !== value.cards.length) context.addIssue({ code: 'custom', path: ['cards'], message: 'Card ids must be unique' });
});

/** What the server read from the page. The reader never contacts the page; it only shows these stored values. */
export const linkPreviewContentSchema = z.object({
  url: httpsUrl.nullable().default(null),
  title: z.string().trim().max(200).default(''), description: z.string().trim().max(500).default(''),
  siteName: z.string().trim().max(100).default(''),
  imageUrl: httpsUrl.nullable().default(null),
}).strict();
export type LongreadLinkPreview = z.infer<typeof linkPreviewContentSchema>;

export const MAX_DIALOGUE_CHARACTERS = 6;
export const MAX_DIALOGUE_LINES = 60;
export const dialogueContentSchema = z.object({
  stepByStep: z.boolean().default(true),
  characters: z.array(z.object({ id: z.guid(), name: plain(1, 40), color: hexColor.default('#2563EB') }).strict()).min(1).max(MAX_DIALOGUE_CHARACTERS),
  lines: z.array(z.object({ id: z.guid(), characterId: z.guid(), text: plain(1, 600) }).strict()).min(1).max(MAX_DIALOGUE_LINES),
}).strict().superRefine((value, context) => {
  const ids = new Set(value.characters.map((character) => character.id));
  if (ids.size !== value.characters.length) context.addIssue({ code: 'custom', path: ['characters'], message: 'Character ids must be unique' });
  value.lines.forEach((line, index) => { if (!ids.has(line.characterId)) context.addIssue({ code: 'custom', path: ['lines', index, 'characterId'], message: 'A line must belong to a character of this dialogue' }); });
  if (new Set(value.lines.map((line) => line.id)).size !== value.lines.length) context.addIssue({ code: 'custom', path: ['lines'], message: 'Line ids must be unique' });
});

/**
 * PR 590: an animated illustration. `image` is a GIF, animated WebP, APNG or SVG, `lottie` is a Lottie JSON file, `video` is a short muted loop (MP4/WebM).
 * The file is validated when it is uploaded; the reader shows a still first frame for print, reduced motion and saved data, and always offers «Pause».
 */
export const ANIMATION_KINDS = ['image', 'lottie', 'video'] as const;
export const ANIMATION_LOOPS = ['once', 'loop'] as const;
export const CHARACTER_HEROES = ['person', 'worker', 'smiley', 'robot'] as const;
export const CHARACTER_ACTIONS = ['run', 'walk', 'wave', 'smile', 'cry', 'surprise', 'think', 'celebrate', 'thumbsUp', 'turn', 'jump', 'sway', 'wink', 'spin'] as const;
export const characterContentSchema = z.object({
  hero: z.enum(CHARACTER_HEROES).default('person'),
  action: z.enum(CHARACTER_ACTIONS).default('run'),
  direction: z.enum(['left', 'right']).default('right'),
  width: z.number().int().min(10).max(100).default(40),
  loop: z.enum(ANIMATION_LOOPS).default('loop'),
  trigger: z.enum(['visible', 'click']).default('visible'),
  alt: plain(1, 2000),
}).strict();
export type LongreadCharacter = z.infer<typeof characterContentSchema>;
export const MAX_LOOP_VIDEO_SECONDS = 15;
export const animationContentSchema = z.object({
  kind: z.enum(ANIMATION_KINDS).default('image'),
  fileId, alt: z.string().max(2000).default(''), decorative: z.boolean().default(false),
  caption: richTextSchema(2000).default(''),
  width: z.number().int().min(10).max(100).default(100),
  align: z.enum(['start', 'center', 'end']).default('center'),
  loop: z.enum(ANIMATION_LOOPS).default('loop'),
}).strict();

/**
 * PR 591: the «Animate» window. The result is data only (a preset, shapes, numbers and short plain texts) kept in the picture block;
 * the reader computes it on the device. The picture file is never changed.
 */
export const IMAGE_MOTION_PRESETS = ['zoom', 'panRight', 'panLeft', 'kenBurns', 'sway', 'pulse', 'revealLeft', 'revealBottom', 'revealCircle', 'shimmer', 'jump', 'tilt'] as const;
export const IMAGE_PART_MOTIONS = ['sway', 'pulse', 'rotate', 'appear', 'float', 'glow'] as const;
export const IMAGE_PART_SHAPES = ['rect', 'ellipse', 'free'] as const;
export const IMAGE_CALLOUT_KINDS = ['arrow', 'frame', 'highlight', 'marker', 'label'] as const;
export const IMAGE_MOTION_MODES = ['preset', 'parts', 'steps'] as const;
export const MAX_IMAGE_PARTS = 8;
export const MAX_IMAGE_STEPS = 5;
export const MAX_IMAGE_CALLOUTS = 10;
export const MAX_FREE_POINTS = 24;
const percent = z.number().min(0).max(100);
export const imageMotionSchema = z.object({
  mode: z.enum(IMAGE_MOTION_MODES).default('preset'),
  preset: z.enum(IMAGE_MOTION_PRESETS).default('zoom'),
  speed: z.enum(['slow', 'normal', 'fast']).default('normal'),
  repeat: z.enum(['once', 'loop']).default('loop'),
  /** The frame shown in print and PDF: the picture as it is, or the state at the end of the animation. */
  printFrame: z.enum(['start', 'end']).default('start'),
  parts: z.array(z.object({
    id: z.guid(),
    shape: z.enum(IMAGE_PART_SHAPES),
    /** Percentages of the picture. A rectangle or oval is two opposite corners; a free contour is 3–24 points. */
    points: z.array(z.object({ x: percent, y: percent }).strict()).min(2).max(MAX_FREE_POINTS),
    motion: z.enum(IMAGE_PART_MOTIONS).default('sway'),
    delay: z.number().min(0).max(10).default(0),
  }).strict()).max(MAX_IMAGE_PARTS).default([]),
  steps: z.array(z.object({
    scale: z.number().int().min(50).max(300).default(100),
    x: z.number().int().min(-50).max(50).default(0), y: z.number().int().min(-50).max(50).default(0),
    rotate: z.number().int().min(-45).max(45).default(0),
    opacity: z.number().int().min(10).max(100).default(100),
  }).strict()).max(MAX_IMAGE_STEPS).default([]),
  callouts: z.array(z.object({
    id: z.guid(),
    kind: z.enum(IMAGE_CALLOUT_KINDS),
    x: percent, y: percent, w: z.number().min(2).max(100).default(20), h: z.number().min(2).max(100).default(12),
    /** The note or the number of a marker; plain text. */
    text: z.string().trim().max(100).default(''),
    /** The step (1-based) at which it appears. */
    step: z.number().int().min(1).max(MAX_IMAGE_STEPS).default(1),
  }).strict()).max(MAX_IMAGE_CALLOUTS).default([]),
}).strict().superRefine((value, context) => {
  value.parts.forEach((part, index) => {
    if (part.shape !== 'free' && part.points.length !== 2) context.addIssue({ code: 'custom', path: ['parts', index, 'points'], message: 'A rectangle or oval needs two corners' });
    if (part.shape === 'free' && part.points.length < 3) context.addIssue({ code: 'custom', path: ['parts', index, 'points'], message: 'A contour needs at least three points' });
  });
  if (new Set(value.parts.map((part) => part.id)).size !== value.parts.length) context.addIssue({ code: 'custom', path: ['parts'], message: 'Part ids must be unique' });
  if (new Set(value.callouts.map((callout) => callout.id)).size !== value.callouts.length) context.addIssue({ code: 'custom', path: ['callouts'], message: 'Callout ids must be unique' });
  value.callouts.forEach((callout, index) => { if (callout.step > Math.max(1, value.steps.length)) context.addIssue({ code: 'custom', path: ['callouts', index, 'step'], message: 'A callout step must exist' }); });
  if (value.mode === 'parts' && !value.parts.length) context.addIssue({ code: 'custom', path: ['parts'], message: 'Mark at least one area' });
  if (value.mode === 'steps' && !value.steps.length) context.addIssue({ code: 'custom', path: ['steps'], message: 'Add at least one step' });
});
export type LongreadImageMotion = z.infer<typeof imageMotionSchema>;

/**
 * PR 594: showing blocks. A gallery or carousel, a «before and after» slider, animated numbers and rings, and steps with a picture that stays in place.
 * Data only: file ids, numbers and short plain texts. Every picture has an alternative text or the «decorative» mark.
 */
export const GALLERY_LAYOUTS = ['grid', 'carousel'] as const;
export const MAX_GALLERY_ITEMS = 24;
export const galleryContentSchema = z.object({
  layout: z.enum(GALLERY_LAYOUTS).default('grid'),
  perRow: z.number().int().min(2).max(4).default(3),
  items: z.array(z.object({
    id: z.guid(), fileId, alt: z.string().max(2000).default(''), decorative: z.boolean().default(false), caption: z.string().trim().max(300).default(''),
  }).strict()).min(1).max(MAX_GALLERY_ITEMS),
}).strict().superRefine((value, context) => {
  if (new Set(value.items.map((item) => item.id)).size !== value.items.length) context.addIssue({ code: 'custom', path: ['items'], message: 'Picture ids must be unique' });
});

const beforeAfterSide = z.object({ fileId, alt: z.string().max(2000).default(''), label: z.string().trim().max(40).default('') }).strict();
export const beforeAfterContentSchema = z.object({
  before: beforeAfterSide.default({ fileId: null, alt: '', label: '' }),
  after: beforeAfterSide.default({ fileId: null, alt: '', label: '' }),
  caption: richTextSchema(2000).default(''),
  /** Where the divider starts, as a percentage of the width. */
  start: z.number().int().min(0).max(100).default(50),
}).strict();

export const COUNTER_KINDS = ['number', 'ring'] as const;
export const MAX_COUNTERS = 8;
export const countersContentSchema = z.object({
  items: z.array(z.object({
    id: z.guid(), kind: z.enum(COUNTER_KINDS).default('number'),
    value: z.number().min(-1_000_000_000).max(1_000_000_000),
    /** The whole of a ring: the value is shown as a part of it. */
    max: z.number().positive().max(1_000_000_000).default(100),
    decimals: z.number().int().min(0).max(2).default(0),
    prefix: z.string().trim().max(10).default(''), suffix: z.string().trim().max(10).default(''),
    label: plain(1, 100),
  }).strict()).min(1).max(MAX_COUNTERS),
}).strict().superRefine((value, context) => {
  if (new Set(value.items.map((item) => item.id)).size !== value.items.length) context.addIssue({ code: 'custom', path: ['items'], message: 'Counter ids must be unique' });
  value.items.forEach((item, index) => { if (item.kind === 'ring' && (item.value < 0 || item.value > item.max)) context.addIssue({ code: 'custom', path: ['items', index, 'value'], message: 'A ring value must lie between 0 and its whole' }); });
});

/** A number as the reader sees it: grouped by the locale, the prefix and the suffix around it (a suffix that starts with a letter is set off by a space). */
export function formatCounterValue(item: { value: number; decimals: number; prefix: string; suffix: string }, value: number = item.value, locale = 'en-US'): string {
  const number = new Intl.NumberFormat(locale, { minimumFractionDigits: item.decimals, maximumFractionDigits: item.decimals }).format(value);
  return `${item.prefix}${number}${item.suffix && /^\p{L}/u.test(item.suffix) ? ' ' : ''}${item.suffix}`;
}

export const MAX_PINNED_STEPS = 12;
export const stepsImageContentSchema = z.object({
  /** The side of the picture on a wide screen. */
  side: z.enum(['start', 'end']).default('end'),
  steps: z.array(z.object({
    id: z.guid(), title: plain(1, 150), text: richTextSchema(1000).default(''),
    /** A step without its own picture keeps the picture of the step before it. */
    fileId, alt: z.string().max(2000).default(''), decorative: z.boolean().default(false),
  }).strict()).min(1).max(MAX_PINNED_STEPS),
}).strict().superRefine((value, context) => {
  if (new Set(value.steps.map((step) => step.id)).size !== value.steps.length) context.addIssue({ code: 'custom', path: ['steps'], message: 'Step ids must be unique' });
});

export type LongreadMarkedImage = z.infer<typeof markedImageContentSchema>;
export type LongreadImageText = z.infer<typeof imageTextContentSchema>;
export type LongreadTimeline = z.infer<typeof timelineContentSchema>;
export type LongreadFlashcards = z.infer<typeof flashcardsContentSchema>;
export type LongreadDialogue = z.infer<typeof dialogueContentSchema>;
export type LongreadAnimation = z.infer<typeof animationContentSchema>;
export type LongreadGallery = z.infer<typeof galleryContentSchema>;
export type LongreadBeforeAfter = z.infer<typeof beforeAfterContentSchema>;
export type LongreadCounters = z.infer<typeof countersContentSchema>;
export type LongreadStepsImage = z.infer<typeof stepsImageContentSchema>;

export const MAX_REACTION_EMOJIS = 6;
/** A question in the text with a few emoji the reader presses; the counts are shown to everyone. */
export const reactionContentSchema = z.object({
  question: plain(1, 300),
  emojis: z.array(plain(1, 16)).min(2).max(MAX_REACTION_EMOJIS),
}).strict().superRefine((value, context) => {
  if (new Set(value.emojis).size !== value.emojis.length) context.addIssue({ code: 'custom', path: ['emojis'], message: 'Emoji must be unique' });
});
export type LongreadReaction = z.infer<typeof reactionContentSchema>;

export const VISUAL_BLOCK_TYPES = ['markedimage', 'imagetext', 'timeline', 'flashcards', 'linkpreview', 'dialogue', 'animation', 'character', 'gallery', 'beforeafter', 'counters', 'stepsimage', 'reaction', 'chart', 'diagram', 'iconcards', 'panorama', 'artwork', 'scenario'] as const;
export type VisualBlockType = typeof VISUAL_BLOCK_TYPES[number];
export const visualBlockSchemas = {
  markedimage: markedImageContentSchema, imagetext: imageTextContentSchema, timeline: timelineContentSchema,
  flashcards: flashcardsContentSchema, linkpreview: linkPreviewContentSchema, dialogue: dialogueContentSchema, animation: animationContentSchema, character: characterContentSchema,
  gallery: galleryContentSchema, beforeafter: beforeAfterContentSchema, counters: countersContentSchema, stepsimage: stepsImageContentSchema,
  reaction: reactionContentSchema, chart: chartContentSchema, diagram: diagramContentSchema, iconcards: iconCardsContentSchema, panorama: panoramaContentSchema, artwork: artworkContentSchema, scenario: scenarioContentSchema,
} as const;

export type VisualBlockContent = {
  markedimage: LongreadMarkedImage; imagetext: LongreadImageText; timeline: LongreadTimeline;
  flashcards: LongreadFlashcards; linkpreview: LongreadLinkPreview; dialogue: LongreadDialogue; animation: LongreadAnimation; character: LongreadCharacter;
  gallery: LongreadGallery; beforeafter: LongreadBeforeAfter; counters: LongreadCounters; stepsimage: LongreadStepsImage; reaction: LongreadReaction;
  chart: LongreadChart; diagram: LongreadDiagram; iconcards: LongreadIconCards; panorama: LongreadPanorama; artwork: LongreadArtwork; scenario: LongreadScenario;
};
/** The checked and normalised payload of a block, or null when it does not pass the strict rules. */
export function parseVisualBlock<T extends VisualBlockType>(type: T, content: unknown): VisualBlockContent[T] | null {
  const parsed = visualBlockSchemas[type].safeParse(content);
  return parsed.success ? parsed.data as VisualBlockContent[T] : null;
}
