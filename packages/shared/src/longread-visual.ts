import { z } from 'zod';
import { richTextSchema } from './rich-text.js';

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
export const MAX_LOOP_VIDEO_SECONDS = 15;
export const animationContentSchema = z.object({
  kind: z.enum(ANIMATION_KINDS).default('image'),
  fileId, alt: z.string().max(2000).default(''), decorative: z.boolean().default(false),
  caption: richTextSchema(2000).default(''),
  width: z.number().int().min(10).max(100).default(100),
  align: z.enum(['start', 'center', 'end']).default('center'),
  loop: z.enum(ANIMATION_LOOPS).default('loop'),
}).strict();

export type LongreadMarkedImage = z.infer<typeof markedImageContentSchema>;
export type LongreadImageText = z.infer<typeof imageTextContentSchema>;
export type LongreadTimeline = z.infer<typeof timelineContentSchema>;
export type LongreadFlashcards = z.infer<typeof flashcardsContentSchema>;
export type LongreadDialogue = z.infer<typeof dialogueContentSchema>;
export type LongreadAnimation = z.infer<typeof animationContentSchema>;

export const VISUAL_BLOCK_TYPES = ['markedimage', 'imagetext', 'timeline', 'flashcards', 'linkpreview', 'dialogue', 'animation'] as const;
export type VisualBlockType = typeof VISUAL_BLOCK_TYPES[number];
export const visualBlockSchemas = {
  markedimage: markedImageContentSchema, imagetext: imageTextContentSchema, timeline: timelineContentSchema,
  flashcards: flashcardsContentSchema, linkpreview: linkPreviewContentSchema, dialogue: dialogueContentSchema, animation: animationContentSchema,
} as const;

export type VisualBlockContent = {
  markedimage: LongreadMarkedImage; imagetext: LongreadImageText; timeline: LongreadTimeline;
  flashcards: LongreadFlashcards; linkpreview: LongreadLinkPreview; dialogue: LongreadDialogue; animation: LongreadAnimation;
};
/** The checked and normalised payload of a block, or null when it does not pass the strict rules. */
export function parseVisualBlock<T extends VisualBlockType>(type: T, content: unknown): VisualBlockContent[T] | null {
  const parsed = visualBlockSchemas[type].safeParse(content);
  return parsed.success ? parsed.data as VisualBlockContent[T] : null;
}
