import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { appearanceContrast } from '@lms/shared/checklist-appearance';
import { accentReadable, longreadThemeSchema, chapterBackgroundReadable, DEFAULT_LONGREAD_THEME, FONT_PRESETS, THEME_LAYOUTS, THEME_MIN_CONTRAST, THEME_PAPER, type ThemeLayout, type FontChoice, type FontPreset, type LongreadTheme } from '@lms/shared/longread-theme';
import { saveDefaultLongreadTheme } from '../../shared/api/longreads.js';
import { ColorField } from '../../shared/ColorField.js';
import { FileStatus, UploadPicker } from '../longread-files/FileEditors.js';
import { LongreadMediaContext } from '../longread-files/Media.js';
import { ThemeFontFaces } from './FontFaces.js';
import { themeProps } from './model.js';
import { MotionFields } from '../longread-motion/MotionFields.js';

/** Quick accent colours: every one reads on white (AA). */
export const ACCENT_SWATCHES = ['#1565C0', '#2E7D32', '#C62828', '#6A1B9A', '#00695C', '#8D4B00'] as const;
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
type Preset = (typeof THEME_PRESETS)[number];
const applied = (theme: LongreadTheme, preset: Preset): LongreadTheme => ({ ...theme, accent: preset.accent, layout: preset.layout, headingFont: { kind: 'preset', preset: preset.heading }, bodyFont: { kind: 'preset', preset: preset.body }, pageBackground: preset.page ?? null, textColor: preset.text ?? null, headingColor: preset.title ?? null });
const chosen = (theme: LongreadTheme, preset: Preset) => (theme.accent ?? '').toUpperCase() === preset.accent.toUpperCase() && (theme.layout ?? 'classic') === preset.layout && theme.headingFont.kind === 'preset' && theme.headingFont.preset === preset.heading;

function Styles({ theme, onChange }: { theme: LongreadTheme; onChange: (theme: LongreadTheme) => void }) {
  const { t } = useTranslation(), id = useId();
  return <>
    <div role="group" aria-label={t('longreadTheme.presetsLabel')} className="lr-theme__row">
      {THEME_PRESETS.map((preset) => <button key={preset.key} type="button" className="ds-button ds-button--secondary ds-button--sm" aria-pressed={chosen(theme, preset)} onClick={() => onChange(applied(theme, preset))}>
        <span aria-hidden="true" style={{ display: 'inline-block', inlineSize: 12, blockSize: 12, borderRadius: 6, marginInlineEnd: 6, background: preset.accent }} />{t(`longreadTheme.presets.${preset.key}`)}
      </button>)}
    </div>
    <div className="lr-theme__row">
      <label htmlFor={id}>{t('longreadTheme.layout')}</label>
      <select id={id} value={theme.layout ?? 'classic'} onChange={(event) => onChange({ ...theme, layout: event.target.value as ThemeLayout })}>
        {THEME_LAYOUTS.map((layout) => <option key={layout} value={layout}>{t(`longreadTheme.layouts.${layout}`)}</option>)}
      </select>
    </div>
  </>;
}

/** Light tints for a chapter background: dark page text stays readable on every one. */
export const BACKGROUND_SWATCHES = ['#FFF4E0', '#E8F5E9', '#E3F2FD', '#F3E5F5', '#FFEBEE', '#F5F5F5'] as const;

/** Quick colours for the page, the text and the headings (all light-theme colours; the contrast is checked on every change). */
const COLOR_SWATCHES = {
  pageBackground: ['#FFFFFF', '#FFF8EE', '#F1F7FF', '#F2FAF4', '#FBF5FF', '#F5F5F5'],
  textColor: ['#172033', '#2E2418', '#1B2A41', '#0F2F1B', '#241530', '#000000'],
  headingColor: ['#4F46E5', '#7A4100', '#0B4F9E', '#1B5E20', '#6A1B9A', '#111827'],
} as const;

type Role = 'headingFont' | 'bodyFont';
const CUSTOM = 'custom';

function FontRow({ role, lessonId, theme, onChange }: { role: Role; lessonId: string; theme: LongreadTheme; onChange: (patch: Partial<LongreadTheme>) => void }) {
  const { t } = useTranslation(), id = useId(), font = theme[role];
  const [rights, setRights] = useState(font.kind === 'custom'), [custom, setCustom] = useState(font.kind === 'custom');
  const value = font.kind === 'custom' || custom ? CUSTOM : font.preset;
  return <div className="lr-theme__row">
    <label htmlFor={id}>{t(`longreadTheme.${role}`)}</label>
    <select id={id} value={value} onChange={(event) => {
      if (event.target.value === CUSTOM) { setCustom(true); return; }
      setCustom(false); onChange({ [role]: { kind: 'preset', preset: event.target.value as FontPreset } satisfies FontChoice });
    }}>
      {FONT_PRESETS.map((preset) => <option key={preset} value={preset}>{t(`longreadTheme.fonts.${preset}`)}</option>)}
      <option value={CUSTOM}>{t('longreadTheme.fonts.custom')}</option>
    </select>
    {value === CUSTOM && <div className="lr-theme__custom">
      {font.kind === 'custom' && <p>{t('longreadTheme.customName', { name: font.name })} <FileStatus lessonId={lessonId} fileId={font.fileId} /></p>}
      <label><input type="checkbox" checked={rights} onChange={(event) => setRights(event.target.checked)} /> {t('longreadTheme.rights')}</label>
      {rights ? <UploadPicker lessonId={lessonId} category="font" onCreated={(files) => {
        const file = files[0]!;
        onChange({ [role]: { kind: 'custom', fileId: file.id, name: file.fileName.replace(/\.(woff2?|WOFF2?)$/, '').slice(0, 80) || 'Font', rightsConfirmed: true } satisfies FontChoice });
      }} /> : <p>{t('longreadTheme.needRights')}</p>}
    </div>}
  </div>;
}

/** PR 557: the «Оформление» section of the editor: accent colour, heading and body fonts, a sample, and «make default». */
export function ThemePanel({ lessonId, theme, canSetDefault, onChange }: { lessonId: string; theme: LongreadTheme | undefined; canSetDefault: boolean; onChange: (theme: LongreadTheme | undefined) => void }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState<{ kind: 'status' | 'alert'; key: string } | null>(null), [busy, setBusy] = useState(false), [rejected, setRejected] = useState<string | null>(null), [colorProblem, setColorProblem] = useState<string | null>(null);
  const current = theme ?? DEFAULT_LONGREAD_THEME, sample = themeProps(theme);
  const ratio = current.accent ? appearanceContrast(current.accent, THEME_PAPER) : 0;
  async function makeDefault() {
    setBusy(true); setMessage(null);
    const preset = (font: FontChoice): FontChoice => font.kind === 'custom' ? { kind: 'preset', preset: 'system' } : font;
    try {
      await saveDefaultLongreadTheme({ ...current, headingFont: preset(current.headingFont), bodyFont: preset(current.bodyFont) });
      setMessage({ kind: 'status', key: current.headingFont.kind === 'custom' || current.bodyFont.kind === 'custom' ? 'defaultSavedNoFont' : 'defaultSaved' });
    } catch { setMessage({ kind: 'alert', key: 'defaultError' }); } finally { setBusy(false); }
  }
  return <details className="admin-card lr-theme" style={{ marginBlock: 12, minWidth: 0 }}>
    <summary style={{ minHeight: 44 }}>{t('longreadTheme.title')}</summary>
    <p>{t('longreadTheme.help')}</p>
    <Styles theme={current} onChange={onChange} />
    <ColorField label={t('longreadTheme.accent')} showLabel value={current.accent ?? undefined} swatches={ACCENT_SWATCHES} fallback="#1565C0"
      onChange={(color) => { if (accentReadable(color)) { setRejected(null); onChange({ ...current, accent: color }); } else setRejected(color); }}
      onUnset={() => { setRejected(null); onChange({ ...current, accent: null }); }} />
    {rejected && <p role="alert">{t('longreadTheme.accentTooLight', { color: rejected })}</p>}
    {current.accent && <p>{t('longreadTheme.accentContrast', { ratio: ratio.toFixed(1), min: THEME_MIN_CONTRAST })}</p>}
    <fieldset className="lr-theme__colors">
      <legend>{t('longreadTheme.colors')}</legend>
      {(['pageBackground', 'textColor', 'headingColor'] as const).map((field) => <ColorField key={field} label={t(`longreadTheme.${field}`)} showLabel value={current[field] ?? undefined} swatches={COLOR_SWATCHES[field]} fallback={COLOR_SWATCHES[field][0]}
        onChange={(color) => { const next = { ...current, [field]: color }; if (longreadThemeSchema.safeParse(next).success) { setColorProblem(null); onChange(next); } else setColorProblem(field); }}
        onUnset={() => { setColorProblem(null); onChange({ ...current, [field]: null }); }} />)}
      {colorProblem && <p role="alert">{t('longreadTheme.colorTooLow', { name: t(`longreadTheme.${colorProblem}`) })}</p>}
      <small>{t('longreadTheme.colorsHelp')}</small>
    </fieldset>
    <FontRow role="headingFont" lessonId={lessonId} theme={current} onChange={(patch) => onChange({ ...current, ...patch })} />
    <FontRow role="bodyFont" lessonId={lessonId} theme={current} onChange={(patch) => onChange({ ...current, ...patch })} />
    <p>{t('longreadTheme.fontNote')}</p>
    <MotionFields value={current.motion} onChange={(motion) => onChange({ ...current, motion })} />
    <LongreadMediaContext.Provider value={{ lessonId, version: null }}>
      <div className={`lr-theme__sample ${sample?.className ?? ''}`} style={sample?.style} aria-label={t('longreadTheme.preview')} role="group">
        <ThemeFontFaces theme={theme} />
        <h3>{t('longreadTheme.sampleTitle')}</h3>
        <p>{t('longreadTheme.sampleText')}</p>
        <span className="admin-btn admin-btn--primary">{t('longreadTheme.sampleButton')}</span>
      </div>
    </LongreadMediaContext.Provider>
    <div className="admin-table-actions lr-toolbar">
      {canSetDefault && <button type="button" className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => void makeDefault()}>{t('longreadTheme.makeDefault')}</button>}
      <button type="button" className="admin-btn admin-btn--secondary" disabled={!theme} onClick={() => { setRejected(null); onChange(undefined); }}>{t('longreadTheme.reset')}</button>
    </div>
    {message && <p role={message.kind}>{t(`longreadTheme.${message.key}`)}</p>}
  </details>;
}

/** The background colour of one chapter: light tints only, so the dark page text stays readable. */
export function ChapterBackground({ value, onChange }: { value: string | null | undefined; onChange: (color: string | null) => void }) {
  const { t } = useTranslation();
  const [rejected, setRejected] = useState(false);
  return <div className="admin-card lr-theme" style={{ marginBlock: 12 }}>
    <ColorField label={t('longreadTheme.chapterBackground')} showLabel value={value ?? undefined} swatches={BACKGROUND_SWATCHES} fallback="#FFF4E0"
      onChange={(color) => { if (chapterBackgroundReadable(color)) { setRejected(false); onChange(color); } else setRejected(true); }}
      onUnset={() => { setRejected(false); onChange(null); }} />
    <small>{t('longreadTheme.chapterBackgroundHelp')}</small>
    {rejected && <p role="alert">{t('longreadTheme.chapterBackgroundTooDark')}</p>}
  </div>;
}
