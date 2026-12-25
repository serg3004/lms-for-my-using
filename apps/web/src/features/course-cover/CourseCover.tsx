import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { COURSE_ICONS, COVER_COLORS, type CourseIcon, type CoverColor } from '@lms/shared/constants/course-cover';

import { getCourseCoverBlob } from '../../shared/api/courses.js';
import { useProtectedImage } from '../../shared/useProtectedImage.js';

const PATHS: Record<CourseIcon, string> = {
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3Zm3 13h8',
  shield: 'M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6Z',
  briefcase: 'M4 8h16v11H4Zm5 0V5h6v3',
  chart: 'M5 20V10m5 10V4m5 16v-7m5 7H3',
  people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6Zm-6 9a6 6 0 0 1 12 0m1-9a3 3 0 1 0 0-6m3 15a6 6 0 0 0-3-5',
  star: 'M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9Z',
};

/** Stage 28.4: the course's own picture; it covers the whole cover area and the icon stays underneath while it loads or when it fails. */
function CoverPicture({ courseId, version }: { courseId: string; version: string }) {
  const image = useProtectedImage(() => getCourseCoverBlob(courseId), `${courseId}:${version}`);
  const [broken, setBroken] = useState<string | null>(null);
  if (image.status !== 'ready' || image.url === broken) return null;
  return <img alt="" onError={() => setBroken(image.url)} src={image.url} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />;
}

/**
 * Stage 27.5: the cover of a course card, a palette colour and an icon (the default look when both are empty).
 * Stage 28.4: with `picture` (the course id and the time the picture was set) the course's own image is shown instead.
 */
export function CourseCover({ color, icon, height = 56, large = false, picture }: { color?: string | null; icon?: string | null; height?: number; large?: boolean; picture?: { courseId: string; updatedAt: string | null | undefined } }) {
  const tone = (COVER_COLORS as readonly string[]).includes(color ?? '') ? (color as CoverColor) : 'purple';
  const path = PATHS[(COURSE_ICONS as readonly string[]).includes(icon ?? '') ? (icon as CourseIcon) : 'book'];
  return <div aria-hidden="true" className={`folder-glyph--${tone}${large ? ` cover--${tone}` : ''}`} style={{
    height, display: 'grid', placeItems: 'center', position: 'relative', overflow: 'hidden',
    ...(large ? { color: '#fff' } : {
      color: 'var(--color-folder)',
      background: 'color-mix(in srgb, var(--color-folder) 16%, var(--color-surface))',
    }),
  }}>
    <svg width={Math.round(height * 0.5)} height={Math.round(height * 0.5)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
    {picture?.updatedAt ? <CoverPicture courseId={picture.courseId} version={picture.updatedAt} /> : null}
  </div>;
}

/** Colour swatches and icon choice of the course form. */
export function CourseCoverPicker({ color, icon, onChange }: {
  color: string | null; icon: string | null; onChange: (next: { color: string | null; coverIcon: string | null }) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  return <fieldset className="folder-colors" style={{ border: 0, padding: 0, margin: '0 0 12px' }}>
    <legend style={{ fontSize: 'var(--text-sm)', marginBottom: 6 }}>{t('common.courseCover.title', 'Cover')}</legend>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 8 }}>
      {COVER_COLORS.map((value) => <label key={value} style={{ position: 'relative', display: 'inline-flex' }}>
        <input type="radio" name={`${name}-color`} checked={(color ?? 'purple') === value} onChange={() => onChange({ color: value, coverIcon: icon })} aria-label={t(`common.courseCover.color.${value}`, value)} />
        <span className={`folder-glyph folder-glyph--${value}`} aria-hidden="true" style={{ width: 28, height: 28, borderRadius: 999, background: 'var(--color-folder)' }} />
      </label>)}
    </div>
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      {COURSE_ICONS.map((value) => <label key={value} style={{ position: 'relative', display: 'inline-flex' }}>
        <input type="radio" name={`${name}-icon`} checked={(icon ?? 'book') === value} onChange={() => onChange({ color, coverIcon: value })} aria-label={t(`common.courseCover.icon.${value}`, value)}
          style={{ position: 'absolute', inset: 0, opacity: 0, margin: 0, cursor: 'pointer' }} />
        <span className={`folder-glyph--${color ?? 'purple'}`} style={{ width: 36, height: 36, display: 'grid', placeItems: 'center', borderRadius: 8, color: 'var(--color-folder)', border: `2px solid ${(icon ?? 'book') === value ? 'var(--color-folder)' : 'var(--color-border)'}` }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={PATHS[value]} /></svg>
        </span>
      </label>)}
    </div>
  </fieldset>;
}
