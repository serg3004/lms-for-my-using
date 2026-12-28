import { useEffect, useRef } from 'react';
import { loadPresetFont } from './presetFonts.js';
import { useLongreadImageUrl } from '../longread-files/Media.js';
import { readTheme, safeFontUrl } from './model.js';

/**
 * The font file is fetched with a short-lived address; the first address is kept so the font is not loaded again when the
 * address is renewed. Until the font arrives (or when it cannot be loaded) the text shows in the system font.
 */
function FontFace({ fileId, role }: { fileId: string; role: 'heading' | 'body' }) {
  const { url } = useLongreadImageUrl(fileId);
  const first = useRef('');
  if (url && !first.current) first.current = url;
  const safe = first.current ? safeFontUrl(first.current) : null;
  return safe ? <style>{`@font-face{font-family:"lr-font-${role}";src:url("${safe}");font-display:swap}`}</style> : null;
}
/** Renders inside `LongreadMediaContext`. */
export function ThemeFontFaces({ theme }: { theme: unknown }) {
  const parsed = readTheme(theme);
  const heading = parsed?.headingFont.kind === 'preset' ? parsed.headingFont.preset : null, body = parsed?.bodyFont.kind === 'preset' ? parsed.bodyFont.preset : null;
  useEffect(() => { for (const preset of [heading, body]) if (preset) loadPresetFont(preset); }, [heading, body]);
  if (!parsed) return null;
  return <>
    {parsed.headingFont.kind === 'custom' && <FontFace key={parsed.headingFont.fileId} fileId={parsed.headingFont.fileId} role="heading" />}
    {parsed.bodyFont.kind === 'custom' && <FontFace key={parsed.bodyFont.fileId} fileId={parsed.bodyFont.fileId} role="body" />}
  </>;
}
