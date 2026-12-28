import type { CSSProperties } from 'react';
import type { ArtworkId } from '@lms/shared/longread-visual';
import { ARTWORK_HEIGHT, ARTWORK_WIDTH, pageColour } from './artwork.js';
import { ARTWORK, type Shape } from './artworkScenes.js';

function ShapeNode({ shape }: { shape: Shape }) {
  const fill = (letter: string): CSSProperties => ({ fill: pageColour(letter) });
  if (shape[0] === 'r') return <rect x={shape[1]} y={shape[2]} width={shape[3]} height={shape[4]} rx={shape[6] ?? 0} style={fill(shape[5])} />;
  if (shape[0] === 'c') return <circle cx={shape[1]} cy={shape[2]} r={shape[3]} style={fill(shape[4])} />;
  if (shape[0] === 'p') return <path d={shape[1]} style={fill(shape[2])} />;
  return <path d={shape[1]} strokeWidth={shape[3]} strokeLinecap="round" strokeLinejoin="round" style={{ fill: 'none', stroke: pageColour(shape[2]) }} />;
}

/** A built-in illustration; without `label` it is decoration and a reader program passes it by. */
export function Artwork({ id, label }: { id: ArtworkId; label?: string }) {
  return <svg className="lg-art" viewBox={`0 0 ${ARTWORK_WIDTH} ${ARTWORK_HEIGHT}`} focusable="false" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
    <rect width={ARTWORK_WIDTH} height={ARTWORK_HEIGHT} style={{ fill: pageColour('L') }} />
    {ARTWORK[id].map((shape, index) => <ShapeNode key={index} shape={shape} />)}
  </svg>;
}
