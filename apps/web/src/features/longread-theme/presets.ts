import { type FontPreset, type LongreadTheme, type ThemeLayout } from '@lms/shared/longread-theme';

/** Ready-made styles of a whole longread: the layout, the fonts and the colours in one click. The look of the LMS is not touched. */
export const THEME_PRESETS = [
  { key: 'indigo', accent: '#4F46E5', heading: 'system', body: 'system', layout: 'classic' },
  { key: 'blue', accent: '#1565C0', heading: 'system', body: 'system', layout: 'classic' },
  { key: 'green', accent: '#2E7D32', heading: 'rounded', body: 'system', layout: 'classic' },
  { key: 'warm', accent: '#8D4B00', heading: 'serif', body: 'serif', layout: 'classic', page: '#FFF8EE', text: '#2E2418', title: '#7A4100' },
  { key: 'berry', accent: '#6A1B9A', heading: 'serif', body: 'system', layout: 'classic', page: '#FBF5FF', text: '#241530', title: '#6A1B9A' },
  { key: 'strict', accent: '#00695C', heading: 'mono', body: 'system', layout: 'classic' },
  { key: 'magazine', accent: '#B3261E', heading: 'merriweather', body: 'lora', layout: 'magazine' },
  { key: 'cards', accent: '#0B5CAD', heading: 'manrope', body: 'manrope', layout: 'cards', page: '#F1F7FF', text: '#1B2A41' },
  { key: 'focus', accent: '#1B5E20', heading: 'merriweather', body: 'merriweather', layout: 'focus' },
  { key: 'bold', accent: '#A84300', heading: 'montserrat', body: 'rubik', layout: 'magazine', page: '#FFF8EE', text: '#2E2418', title: '#7A4100' },
] as { key: string; accent: string; heading: FontPreset; body: FontPreset; layout: ThemeLayout; page?: string; text?: string; title?: string }[];
export type Preset = (typeof THEME_PRESETS)[number];
export const appliedPreset = (theme: LongreadTheme, preset: Preset): LongreadTheme => ({ ...theme, accent: preset.accent, layout: preset.layout, headingFont: { kind: 'preset', preset: preset.heading }, bodyFont: { kind: 'preset', preset: preset.body }, pageBackground: preset.page ?? null, textColor: preset.text ?? null, headingColor: preset.title ?? null });
export const chosenPreset = (theme: LongreadTheme, preset: Preset) => (theme.accent ?? '').toUpperCase() === preset.accent.toUpperCase() && (theme.layout ?? 'classic') === preset.layout && theme.headingFont.kind === 'preset' && theme.headingFont.preset === preset.heading;
