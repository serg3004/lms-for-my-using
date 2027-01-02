import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { LongreadSection } from '@lms/shared/longread-theme';
import { useLongreadImageUrl } from '../longread-files/Media.js';

const colors = {
  surface: 'var(--color-surface)',
  muted: 'var(--color-surface-secondary)',
  accent: 'color-mix(in srgb, var(--color-primary) 9%, var(--color-surface))',
};
const spacing = { small: '1rem', medium: '2rem', large: '4rem' };
const widths = { narrow: '42ch', normal: '68ch', full: '100%' };
type MediaBackground = Extract<LongreadSection['background'], { kind: 'image' | 'video' }>;
type Connection = EventTarget & { saveData?: boolean };
type Vars = CSSProperties & Record<`--${string}`, string>;

const foregroundTokens = ['text', 'text-muted', 'text-subtle', 'primary', 'border'];
export const sectionColorTokens: Vars = Object.fromEntries(foregroundTokens.map((name) => [`--lr-section-${name}`, `var(--color-${name})`]));
const sectionForeground: Vars = Object.fromEntries(foregroundTokens.map((name) => [`--color-${name}`, `var(--lr-section-${name})`]));
const mediaForeground: Vars = Object.fromEntries(foregroundTokens.map((name) => [`--color-${name}`, '#fff']));
const fillArea: CSSProperties = { position: 'absolute', inset: 0, inlineSize: '100%', blockSize: '100%', objectFit: 'cover' };

function useMediaPreferences(fixed: boolean, video: boolean) {
  const [preferences, setPreferences] = useState({ motion: false, autoplay: false });
  useEffect(() => {
    if ((!fixed && !video) || !window.matchMedia) return;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const reducedData = video ? window.matchMedia('(prefers-reduced-data: reduce)') : undefined;
    const print = video ? window.matchMedia('print') : undefined;
    const connection = video ? (navigator as Navigator & { connection?: Connection }).connection : undefined;
    const update = () => setPreferences({
      motion: !reducedMotion.matches,
      autoplay: video && !reducedMotion.matches && !reducedData?.matches && !print?.matches && !connection?.saveData,
    });
    const sources = [reducedMotion, reducedData, print, connection];
    sources.forEach((source) => source?.addEventListener('change', update));
    update();
    return () => sources.forEach((source) => source?.removeEventListener('change', update));
  }, [fixed, video]);
  return preferences;
}

const backgroundFill = (background: LongreadSection['background']) => background.kind === 'color' ? colors[background.color]
  : background.kind === 'gradient' ? `linear-gradient(135deg, ${colors[background.from]}, ${colors[background.to]})` : undefined;

/** The layer behind the text: it stays on the screen while the section scrolls past when the section asks for it. */
const backdropStyle = (fixed: boolean): CSSProperties => ({
  gridArea: '1 / 1', pointerEvents: 'none', position: fixed ? 'sticky' : 'relative',
  ...(fixed && { insetBlockStart: 0, alignSelf: 'start', blockSize: 'min(100%, 100svh)' }),
});

const textStyleOf = (section: LongreadSection, onMedia: boolean): CSSProperties => ({
  ...(onMedia ? mediaForeground : sectionForeground), color: 'var(--color-text)',
  gridArea: '1 / 1', position: 'relative', alignSelf: 'center',
  boxSizing: 'border-box', inlineSize: '100%', maxInlineSize: widths[section.width],
  marginInline: section.align === 'center' ? 'auto' : section.align === 'start' ? '0 auto' : 'auto 0',
  padding: `${spacing[section.padding]} clamp(.75rem, 4cqi, 2rem)`, textAlign: section.align,
});

export function SectionBlock({ section, children, t, inReader }: { section: LongreadSection; children: ReactNode; t: TFunction; inReader: boolean }) {
  const { background } = section;
  const media = background.kind === 'image' || background.kind === 'video' ? background : null;
  const fill = backgroundFill(background);
  const preferences = useMediaPreferences(section.fixed && inReader, background.kind === 'video' && inReader);
  const layerStyle = backdropStyle(section.fixed && inReader && preferences.motion);
  const contentStyle = textStyleOf(section, Boolean(media));

  return <div className="lr-section" style={{
    ...sectionForeground, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', isolation: 'isolate', overflow: 'clip', marginBlock: '1rem',
    minBlockSize: inReader && section.height === 'screen' ? '100svh' : undefined, background: media ? '#000' : undefined,
  }}>
    {media ? <SectionMedia key={media.kind} background={media} t={t} autoplay={preferences.autoplay}
      layerStyle={layerStyle} contentStyle={contentStyle}>{children}</SectionMedia> : <>
      <div className="lr-no-print" style={{ ...layerStyle, background: fill }} />
      <div className="lr-section-content" style={contentStyle}>{children}</div>
    </>}
  </div>;
}

function SectionMedia({ background, children, t, autoplay, layerStyle, contentStyle }: {
  background: MediaBackground; children: ReactNode; t: TFunction; autoplay: boolean; layerStyle: CSSProperties; contentStyle: CSSProperties;
}) {
  const video = background.kind === 'video' ? background : null;
  const poster = useLongreadImageUrl(video ? video.poster.fileId : background.fileId);
  const [paused, setPaused] = useState(false);
  const [visible, setVisible] = useState(false);
  const layer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!video?.fileId || !autoplay || !layer.current) return;
    if (!window.IntersectionObserver) { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(!!entry?.isIntersecting));
    observer.observe(layer.current);
    return () => observer.disconnect();
  }, [autoplay, video?.fileId]);
  const load = !!video?.fileId && autoplay && visible;
  const file = useLongreadImageUrl(load ? video.fileId : null);
  const player = useRef<HTMLVideoElement>(null);
  const [failed, setFailed] = useState('');
  const source = load && file.url !== failed ? file.url : '';

  useEffect(() => {
    const element = player.current;
    if (paused) element?.pause();
    else if (element) void element.play().catch(() => {});
  }, [paused, source]);

  return <>
    <div className="lr-no-print" ref={layer} style={layerStyle}>
      {poster.url && <img src={poster.url} alt="" draggable={false} style={fillArea} />}
      {source && <video ref={player} src={source} poster={poster.url || undefined} style={fillArea}
        autoPlay={!paused} muted loop playsInline aria-hidden="true" onError={() => setFailed(source)} />}
      <div style={{ ...fillArea, background: '#000', opacity: background.dim / 100 }} />
    </div>
    <div className="lr-section-content" style={contentStyle}>
      {video && poster.url && <div className="lr-print-media" hidden>
        <img src={poster.url} alt="" style={{ display: 'block', maxInlineSize: '100%', maxBlockSize: '12cm' }} />
      </div>}
      {children}
      {source && <button type="button" className="ds-button ds-button--secondary lr-no-print"
        onClick={() => setPaused(!paused)}>{t(paused ? 'longreadSection.play' : 'longreadSection.pause')}</button>}
    </div>
  </>;
}
