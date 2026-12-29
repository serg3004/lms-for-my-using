import { z } from 'zod';
import { richTextSchema } from './rich-text.js';

/**
 * Stage 28.11: blocks that show things rather than tell them: charts from numbers, diagrams of steps, cards with icons and a
 * 360° look around a workplace. Data only (numbers, short plain texts, names of built-in icons and ids of the longread's own files).
 */
const plain = (min: number, max: number) => z.string().trim().min(min).max(max);
const uniqueIds = (items: readonly { id: string }[], context: z.RefinementCtx, path: string) => {
  if (new Set(items.map((item) => item.id)).size !== items.length) context.addIssue({ code: 'custom', path: [path], message: 'Ids must be unique' });
};

/** The built-in icons an author picks from; the web app draws them. */
export const LIBRARY_ICONS = [
  'check', 'warning', 'info', 'star', 'heart', 'phone', 'chat', 'mail', 'clock', 'calendar', 'user', 'users', 'shield', 'lock', 'key', 'fire',
  'exit', 'firstaid', 'helmet', 'mask', 'temperature', 'drop', 'broom', 'trash', 'box', 'truck', 'cart', 'cash', 'card', 'tag', 'percent', 'gift',
  'cup', 'food', 'fridge', 'knife', 'tools', 'bolt', 'bulb', 'book', 'pencil', 'search', 'pin', 'flag', 'target', 'trophy', 'rocket', 'camera',
  'mic', 'globe', 'home', 'store', 'leaf', 'chart',
] as const;
export type LibraryIcon = (typeof LIBRARY_ICONS)[number];

export const CHART_KINDS = ['bar', 'pie', 'line'] as const;
/** A circle with more parts than there are clearly different colours cannot be read. */
export const MAX_CHART_ITEMS = 12;
export const MAX_PIE_ITEMS = 8;
export const chartContentSchema = z.object({
  kind: z.enum(CHART_KINDS).default('bar'),
  title: z.string().trim().max(150).default(''),
  unit: z.string().trim().max(20).default(''),
  items: z.array(z.object({ id: z.guid(), label: plain(1, 60), value: z.number().min(0).max(1_000_000_000) }).strict()).min(1).max(MAX_CHART_ITEMS),
}).strict().superRefine((value, context) => {
  uniqueIds(value.items, context, 'items');
  if (value.kind === 'line' && value.items.length < 2) context.addIssue({ code: 'custom', path: ['items'], message: 'A line needs at least two points' });
  if (value.kind === 'pie' && (value.items.length > MAX_PIE_ITEMS || value.items.every((item) => item.value === 0))) context.addIssue({ code: 'custom', path: ['items'], message: 'A circle takes up to eight parts and needs a number above zero' });
});

export const DIAGRAM_KINDS = ['process', 'cycle', 'pyramid'] as const;
export const MAX_DIAGRAM_ITEMS = 8;
export const diagramContentSchema = z.object({
  kind: z.enum(DIAGRAM_KINDS).default('process'),
  items: z.array(z.object({ id: z.guid(), title: plain(1, 80), text: z.string().trim().max(300).default('') }).strict()).min(2).max(MAX_DIAGRAM_ITEMS),
}).strict().superRefine((value, context) => uniqueIds(value.items, context, 'items'));

export const MAX_ICON_CARDS = 12;
export const iconCardsContentSchema = z.object({
  perRow: z.number().int().min(2).max(4).default(3),
  items: z.array(z.object({ id: z.guid(), icon: z.enum(LIBRARY_ICONS).default('check'), title: plain(1, 100), text: z.string().trim().max(400).default('') }).strict()).min(1).max(MAX_ICON_CARDS),
}).strict().superRefine((value, context) => uniqueIds(value.items, context, 'items'));

export const MAX_PANORAMA_SCENES = 8;
export const MAX_PANORAMA_POINTS = 12;
export const panoramaContentSchema = z.object({
  scenes: z.array(z.object({
    id: z.guid(), title: plain(1, 80),
    /** A 360° photo (equirectangular, twice as wide as high); an ordinary wide photo can be turned left and right. */
    fileId: z.guid().nullable().default(null),
    alt: z.string().max(2000).default(''),
    points: z.array(z.object({
      id: z.guid(), yaw: z.number().min(-180).max(180), pitch: z.number().min(-85).max(85),
      label: plain(1, 60), text: z.string().trim().max(600).default(''),
      /** The scene this point leads to; null only tells about the place. */
      target: z.guid().nullable().default(null),
    }).strict()).max(MAX_PANORAMA_POINTS).default([]),
  }).strict()).min(1).max(MAX_PANORAMA_SCENES),
  caption: richTextSchema(2000).default(''),
}).strict().superRefine((value, context) => {
  uniqueIds(value.scenes, context, 'scenes');
  const scenes = new Set(value.scenes.map((scene) => scene.id));
  value.scenes.forEach((scene, index) => {
    uniqueIds(scene.points, context, 'scenes');
    if (scene.points.some((point) => point.target !== null && !scenes.has(point.target))) context.addIssue({ code: 'custom', path: ['scenes', index, 'points'], message: 'A point must lead to a scene of this block' });
  });
});

export type LongreadChart = z.infer<typeof chartContentSchema>;
export type LongreadDiagram = z.infer<typeof diagramContentSchema>;
export type LongreadIconCards = z.infer<typeof iconCardsContentSchema>;
export type LongreadPanorama = z.infer<typeof panoramaContentSchema>;

/** The platform's own illustrations: a block of their own, and a source of pictures for every picture field. */
export const ARTWORK_IDS = ['safety', 'fire', 'firstaid', 'team', 'welcome', 'checklist', 'clock', 'warehouse', 'office', 'support', 'shop', 'kitchen', 'driving', 'documents', 'idea', 'goal', 'security', 'growth'] as const;
export type ArtworkId = (typeof ARTWORK_IDS)[number];
export const artworkContentSchema = z.object({
  art: z.enum(ARTWORK_IDS).default('safety'),
  /** Empty: the illustration is decoration and a reader program skips it. */
  alt: z.string().trim().max(2000).default(''),
  caption: richTextSchema(2000).default(''),
  width: z.number().int().min(20).max(100).default(100),
  align: z.enum(['start', 'center', 'end']).default('center'),
}).strict();
export type LongreadArtwork = z.infer<typeof artworkContentSchema>;
