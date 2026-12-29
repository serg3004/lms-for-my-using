import { z } from 'zod';
import { appearanceContrast } from './checklist-appearance.js';

/**
 * PR 557: the look of a longread (accent colour, heading and body fonts) and the background colour of a chapter.
 * Everything is data (a colour, a preset name, a file id); the reader turns it into CSS custom properties by allowlist.
 */

export const THEME_INK = '#172033';
export const THEME_PAPER = '#FFFFFF';
export const THEME_DARK_PAPER = '#0F172A';
/** WCAG AA for normal text. */
export const THEME_MIN_CONTRAST = 4.5;
/** The first four are the fonts of the device; the others ship with the platform and have Cyrillic and Kazakh letters. */
export const FONT_PRESETS = ['system', 'serif', 'rounded', 'mono', 'manrope', 'inter', 'montserrat', 'rubik', 'nunito', 'merriweather', 'lora', 'literata'] as const;
export type FontPreset = (typeof FONT_PRESETS)[number];
export const FONT_PRESET_STACKS: Record<FontPreset, string> = {
  system: "system-ui, -apple-system, 'Segoe UI', Roboto, 'Noto Sans', sans-serif",
  serif: "Georgia, 'Noto Serif', 'Times New Roman', serif",
  rounded: "ui-rounded, 'Nunito', 'Segoe UI', system-ui, sans-serif",
  mono: "ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace",
  manrope: "'lr-f-manrope', system-ui, sans-serif",
  inter: "'lr-f-inter', system-ui, sans-serif",
  montserrat: "'lr-f-montserrat', system-ui, sans-serif",
  rubik: "'lr-f-rubik', system-ui, sans-serif",
  nunito: "'lr-f-nunito', system-ui, sans-serif",
  merriweather: "'lr-f-merriweather', Georgia, 'Noto Serif', serif",
  lora: "'lr-f-lora', Georgia, 'Noto Serif', serif",
  literata: "'lr-f-literata', Georgia, 'Noto Serif', serif",
};
/** The page of a longread: how chapters, headings and blocks are laid out. */
export const THEME_LAYOUTS = ['classic', 'magazine', 'cards', 'focus'] as const;
export type ThemeLayout = (typeof THEME_LAYOUTS)[number];
/** A font the author uploaded; only WOFF2 and WOFF are accepted. */
export const FONT_FILE_EXTENSIONS = ['woff2', 'woff'] as const;
export const FONT_FILE_MIME_TYPES = ['font/woff2', 'font/woff'] as const;
export const MAX_FONT_FILE_BYTES = 2 * 1024 * 1024;

const hexColor = z.string().regex(/^#[0-9A-Fa-f]{6}$/, 'Colour must be #RRGGBB');

export const fontChoiceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('preset'), preset: z.enum(FONT_PRESETS) }).strict(),
  /** The author confirms the right to use the font: a custom font cannot be saved without it. */
  z.object({ kind: z.literal('custom'), fileId: z.guid(), name: z.string().trim().min(1).max(80), rightsConfirmed: z.literal(true) }).strict(),
]);
export type FontChoice = z.infer<typeof fontChoiceSchema>;
const systemFont: FontChoice = { kind: 'preset', preset: 'system' };

/** PR 588: appearance animations. Everything is off unless the author turns it on; a longread without `motion` looks as before. */
export const MOTION_EFFECTS = ['none', 'fade', 'up', 'down', 'left', 'right', 'zoom', 'flip', 'turn', 'blur', 'bounce'] as const;
export const MOTION_SPEEDS = ['slow', 'normal', 'fast'] as const;
export const MAX_MOTION_DELAY = 5;
export const longreadMotionSchema = z.object({
  enabled: z.boolean().default(false),
  effect: z.enum(MOTION_EFFECTS).default('fade'),
  speed: z.enum(MOTION_SPEEDS).default('normal'),
  parallax: z.boolean().default(false),
  progressBar: z.boolean().default(false),
  stickyTitle: z.boolean().default(false),
}).strict();
export type LongreadMotion = z.infer<typeof longreadMotionSchema>;
export const DEFAULT_LONGREAD_MOTION: LongreadMotion = { enabled: false, effect: 'fade', speed: 'normal', parallax: false, progressBar: false, stickyTitle: false };

export const longreadThemeSchema = z.object({
  accent: hexColor.nullable().default(null),
  /** The author's own colours of the page, text and headings (light theme only; the dark and contrast modes keep theirs). */
  pageBackground: hexColor.nullable().optional(),
  textColor: hexColor.nullable().optional(),
  headingColor: hexColor.nullable().optional(),
  motion: longreadMotionSchema.optional(),
  layout: z.enum(THEME_LAYOUTS).optional(),
  headingFont: fontChoiceSchema.default(systemFont),
  bodyFont: fontChoiceSchema.default(systemFont),
}).strict().superRefine((theme, context) => {
  if (theme.accent && !accentReadable(theme.accent)) context.addIssue({ code: 'custom', path: ['accent'], message: 'Accent colour is too light: contrast with white must be at least 4.5' });
  const paper = theme.pageBackground ?? THEME_PAPER;
  for (const [field, colour] of [['textColor', theme.textColor ?? (theme.pageBackground ? THEME_INK : null)], ['headingColor', theme.headingColor]] as const) {
    if (colour && appearanceContrast(colour, paper) < THEME_MIN_CONTRAST) context.addIssue({ code: 'custom', path: [field === 'textColor' && !theme.textColor ? 'pageBackground' : field], message: 'Colour does not read on the page background: contrast must be at least 4.5' });
  }
});
export type LongreadTheme = z.infer<typeof longreadThemeSchema>;
/** A longread without its own accent still has its own colour: it never takes the accent of the LMS appearance. */
export const LONGREAD_DEFAULT_ACCENT = '#4F46E5';
export const DEFAULT_LONGREAD_THEME: LongreadTheme = { accent: null, headingFont: systemFont, bodyFont: systemFont };

/** The accent is used for links, marks and buttons with white text, so it has to be readable on white. */
export const accentReadable = (accent: string) => appearanceContrast(accent, THEME_PAPER) >= THEME_MIN_CONTRAST;
/** A chapter background must keep the dark page text readable. */
export const chapterBackgroundReadable = (color: string) => appearanceContrast(THEME_INK, color) >= THEME_MIN_CONTRAST;
export const chapterBackgroundSchema = hexColor.refine(chapterBackgroundReadable, 'Background is too dark for the page text: contrast must be at least 4.5');

const channels = (color: string) => [1, 3, 5].map((index) => Number.parseInt(color.slice(index, index + 2), 16));
const toHex = (values: number[]) => `#${values.map((value) => Math.round(value).toString(16).padStart(2, '0')).join('').toUpperCase()}`;
/** On the dark page the accent is lightened step by step until it reads well (never darkened, never changed in hue). */
export function accentOnDark(accent: string) {
  let color = accent.toUpperCase();
  for (let step = 0; step < 20 && appearanceContrast(color, THEME_DARK_PAPER) < THEME_MIN_CONTRAST; step += 1) color = toHex(channels(color).map((value) => value + (255 - value) * 0.15));
  return color;
}

export const fontFamilyOf = (choice: FontChoice | undefined, role: 'heading' | 'body') =>
  choice?.kind === 'custom' ? `"lr-font-${role}", ${FONT_PRESET_STACKS.system}` : FONT_PRESET_STACKS[choice?.preset ?? 'system'];
/** Custom font file ids of a theme (zero to two). */
export const themeFontFileIds = (theme: LongreadTheme | null | undefined) => [theme?.headingFont, theme?.bodyFont].flatMap((font) => font?.kind === 'custom' ? [font.fileId.toLowerCase()] : []);

export const BLOCK_BACKGROUNDS = ['surface', 'muted', 'accent'] as const;
export const BLOCK_SPACING = ['small', 'medium', 'large'] as const;
export const BLOCK_WIDTHS = ['narrow', 'normal', 'full'] as const;
export const BLOCK_ALIGNMENT = ['start', 'center', 'end'] as const;

export const longreadBlockSettingsSchema = z.object({
  background: z.enum(BLOCK_BACKGROUNDS).optional(),
  backgroundOpacity: z.number().int().min(0).max(100).optional(),
  paddingTop: z.enum(BLOCK_SPACING).optional(),
  paddingBottom: z.enum(BLOCK_SPACING).optional(),
  border: z.boolean().optional(),
  rounded: z.boolean().optional(),
  shadow: z.boolean().optional(),
  align: z.enum(BLOCK_ALIGNMENT).optional(),
  width: z.enum(BLOCK_WIDTHS).optional(),
  /** PR 588: appearance effect of one block; absent = the longread default, `none` = never animate this block. `delay` is in tenths of a second, 0 to 5. */
  effect: z.enum(MOTION_EFFECTS).optional(),
  speed: z.enum(MOTION_SPEEDS).optional(),
  delay: z.number().int().min(0).max(MAX_MOTION_DELAY).optional(),
}).strict();
export type LongreadBlockSettings = z.infer<typeof longreadBlockSettingsSchema>;

export const MAX_LONGREAD_CONTAINER_DEPTH = 3;
export const MAX_LONGREAD_SLOT_BLOCKS = 50;
export const SECTION_HEIGHTS = ['content', 'screen'] as const;
export const SECTION_BACKGROUNDS = ['color', 'gradient', 'image', 'video'] as const;
const sectionColor = z.enum(BLOCK_BACKGROUNDS);
const sectionFile = z.guid().nullable();

export const longreadNestedBlockSchema = z.object({
  id: z.guid(),
  type: z.string().regex(/^[a-z][a-z0-9_]{0,39}$/),
  schemaVersion: z.number().int().min(1).max(1000).default(1),
  title: z.string().trim().max(200).nullable().optional(),
  hidden: z.boolean().optional(),
  content: z.record(z.string(), z.unknown()),
  settings: longreadBlockSettingsSchema.optional(),
}).strict();

export const longreadSectionSchema = z.object({
  height: z.enum(SECTION_HEIGHTS).default('content'),
  align: z.enum(BLOCK_ALIGNMENT).default('center'),
  width: z.enum(BLOCK_WIDTHS).default('normal'),
  padding: z.enum(BLOCK_SPACING).default('medium'),
  fixed: z.boolean().default(false),
  background: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('color'), color: sectionColor }).strict(),
    z.object({ kind: z.literal('gradient'), from: sectionColor, to: sectionColor }).strict(),
    z.object({ kind: z.literal('image'), fileId: sectionFile, dim: z.number().int().min(0).max(100) }).strict(),
    z.object({ kind: z.literal('video'), fileId: sectionFile, poster: z.object({ fileId: sectionFile }).strict(), dim: z.number().int().min(0).max(100) }).strict(),
  ]).default({ kind: 'color', color: 'surface' }),
  blocks: z.array(longreadNestedBlockSchema).max(MAX_LONGREAD_SLOT_BLOCKS).default([]),
}).strict();
export type LongreadSection = z.infer<typeof longreadSectionSchema>;

/** A black scrim maps any image pixel into the luminance interval between black and this gray. */
export function sectionMediaTextReadable(dim: number, foreground = THEME_PAPER): boolean {
  const lightest = toHex(Array<number>(3).fill(Math.ceil(255 * (100 - dim) / 100)));
  return appearanceContrast(foreground, '#000000') > appearanceContrast(lightest, '#000000')
    && appearanceContrast(foreground, lightest) >= THEME_MIN_CONTRAST;
}

export type LongreadPublishWarning = {
  code: 'missing_image_description' | 'section_contrast' | 'missing_video_transcript' | 'heading_order' | 'link_text' | 'text_contrast';
  chapter?: string;
  chapterIndex?: number;
  blockIndex?: number;
};
