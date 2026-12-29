import { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import type { AnimationItem } from 'lottie-web';
import type { LongreadAnimation } from '@lms/shared/longread-visual';
import { RichText, plainText } from '../../shared/RichText.js';
import { useLongreadImageUrl } from '../longread-files/Media.js';

import { reportReaderInteraction } from '../longread-reader/readerInteractionEvent.js';
import { useWanted } from '../longread-motion/paused.js';

const mediaStyle: CSSProperties = { display: 'block', inlineSize: '100%', maxInlineSize: '100%', blockSize: 'auto' };
const reducedQuery = '(prefers-reduced-motion: reduce)';
/** The system asks for less motion, or the connection saves data: nothing starts by itself, the still first frame is shown. */
function motionDiscouraged(): boolean {
  try { return window.matchMedia(reducedQuery).matches || (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true; } catch { return false; }
}

/**
 * PR 590: one animated illustration. It starts when it comes into view, can always be paused, and shows a still first frame in print/PDF,
 * with «reduce motion» and with saved data. The Lottie player is a separate chunk, fetched only when a Lottie animation is on the page.
 */
export default function AnimationView({ content }: { content: LongreadAnimation }) {
  const { t } = useTranslation(), id = useId();
  const { url, error, failed, retry } = useLongreadImageUrl(content.fileId);
  const figure = useRef<HTMLElement>(null), stage = useRef<HTMLDivElement>(null), still = useRef<HTMLCanvasElement>(null), image = useRef<HTMLImageElement>(null), video = useRef<HTMLVideoElement>(null), lottie = useRef<AnimationItem | null>(null);
  const [playing, setPlaying] = useState(false), [visible, setVisible] = useState(false), [chosen, setChosen] = useState<boolean | null>(null), [lottieFailed, setLottieFailed] = useState(false), [version, setVersion] = useState(0);
  const looping = content.loop === 'loop';
  // The author's setting follows the reader's own choice: «Play» or «Pause» wins until the page is left.
  const wanted = useWanted(chosen, setChosen, visible && !motionDiscouraged());

  useEffect(() => {
    const node = figure.current;
    if (!node || typeof IntersectionObserver === 'undefined') { setVisible(true); return; }
    const observer = new IntersectionObserver(([entry]) => setVisible(Boolean(entry?.isIntersecting)), { threshold: 0.25 });
    observer.observe(node); return () => observer.disconnect();
  }, []);
  useEffect(() => { setPlaying(Boolean(wanted)); }, [wanted]);

  /** The still first frame of a picture or of a video, painted on a canvas (it also appears in print). */
  const paintStill = useCallback((source: HTMLImageElement | HTMLVideoElement, width: number, height: number) => {
    const canvas = still.current; if (!canvas || !width || !height) return;
    const scale = Math.min(1, 1600 / Math.max(width, height));
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    try { canvas.getContext('2d')?.drawImage(source, 0, 0, canvas.width, canvas.height); } catch { /* the still stays empty; the live picture is still shown */ }
  }, []);

  useEffect(() => {
    if (content.kind !== 'lottie' || !url) return;
    let cancelled = false, item: AnimationItem | null = null;
    void (async () => {
      try {
        const [{ default: player }, response] = await Promise.all([import('lottie-web/build/player/lottie_light.js'), fetch(url)]);
        if (!response.ok) throw new Error('file');
        const animationData: unknown = await response.json();
        if (cancelled || !stage.current) return;
        item = player.loadAnimation({ container: stage.current, renderer: 'svg', loop: looping, autoplay: false, animationData, rendererSettings: { preserveAspectRatio: 'xMidYMid meet', progressiveLoad: true } } as never);
        item.goToAndStop(0, true); lottie.current = item; setVersion((value) => value + 1);
      } catch { if (!cancelled) setLottieFailed(true); }
    })();
    return () => { cancelled = true; item?.destroy(); lottie.current = null; };
  }, [content.kind, url, looping]);

  useEffect(() => {
    if (content.kind === 'lottie') { if (playing && lottie.current) { lottie.current.play(); reportReaderInteraction(figure.current, 'animation'); } else lottie.current?.goToAndStop(0, true); }
    if (content.kind === 'video') { const element = video.current; if (!element) return; if (playing) void element.play().catch(() => setPlaying(false)); else { element.pause(); element.currentTime = 0; } }
  }, [playing, version, content.kind, url]);
  useEffect(() => {
    // Printing and PDF take the still frame: pictures use the canvas by CSS, Lottie and video are rewound.
    const before = () => { lottie.current?.goToAndStop(0, true); const element = video.current; if (element) { element.pause(); element.currentTime = 0; } };
    window.addEventListener('beforeprint', before); return () => window.removeEventListener('beforeprint', before);
  }, []);

  if (!content.fileId) return <p role="status">{t('longreadFiles.noImage')}</p>;
  const label = content.decorative ? '' : content.alt, caption = plainText(content.caption) ? <figcaption><RichText value={content.caption} /></figcaption> : null;
  const align = content.align === 'start' ? { marginInlineEnd: 'auto' } : content.align === 'end' ? { marginInlineStart: 'auto' } : { marginInline: 'auto' };
  return <figure ref={figure} className="la" data-kind={content.kind} style={{ width: `${content.width}%`, marginBlock: 16, minInlineSize: 0, maxInlineSize: '100%', ...align }}>
    {!url ? <p role="status">{t(error ? 'longreadFiles.unavailable' : 'longreadFiles.checking')}{error && <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} onClick={retry}>{t('longread.retry')}</button>}</p> : <>
      <div className="la-frame" style={{ position: 'relative', lineHeight: 0 }}>
        {content.kind === 'image' && <>
          <canvas ref={still} className="la-still lr-print-media" style={{ ...mediaStyle, display: playing ? 'none' : 'block', marginBlock: 0 }} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true} hidden={playing} />
          {playing && <img ref={image} key={`${url}:${version}`} className="la-live lr-no-print" style={mediaStyle} src={url} alt={label} decoding="async" onError={failed}
            onLoad={(event) => { const picture = event.currentTarget; paintStill(picture, picture.naturalWidth || picture.clientWidth || 300, picture.naturalHeight || picture.clientHeight || 150); reportReaderInteraction(picture, 'animation'); }} />}
          {!playing && <img ref={image} className="la-probe ui-visually-hidden lr-no-print" style={{ opacity: 0, pointerEvents: 'none' }} src={url} alt="" aria-hidden="true" decoding="async" onError={failed}
            onLoad={(event) => { const picture = event.currentTarget; paintStill(picture, picture.naturalWidth || 300, picture.naturalHeight || 150); }} />}
        </>}
        {content.kind === 'video' && <video ref={video} className="la-live" style={mediaStyle} src={url} muted playsInline loop={looping} preload="auto" aria-label={label || undefined} aria-hidden={label ? undefined : true} onError={failed}
          onPlaying={(event) => reportReaderInteraction(event.currentTarget, 'animation')} onEnded={() => setPlaying(false)} onLoadedData={(event) => { event.currentTarget.currentTime = 0; }} />}
        {content.kind === 'lottie' && (lottieFailed
          ? <p role="status">{t('longreadAnimation.lottieFailed')}</p>
          : <div ref={stage} className="la-live la-lottie" style={mediaStyle} role={label ? 'img' : undefined} aria-label={label || undefined} aria-hidden={label ? undefined : true} />)}
      </div>
      <div className="la-controls lr-no-print" style={{ display: 'flex', alignItems: 'center', gap: 8, marginBlockStart: 8, lineHeight: 'normal' }}>
        <button type="button" className="admin-btn admin-btn--secondary" style={{ minBlockSize: 44 }} aria-describedby={`${id}-state`} onClick={() => { setChosen(!playing); }}>{t(playing ? 'longreadAnimation.pause' : 'longreadAnimation.play')}</button>
        <span id={`${id}-state`} className="ui-visually-hidden" role="status">{t(playing ? 'longreadAnimation.playing' : 'longreadAnimation.paused')}</span>
      </div>
    </>}
    {caption}
  </figure>;
}
