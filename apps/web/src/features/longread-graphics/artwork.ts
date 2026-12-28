import type { ArtworkId } from '@lms/shared/longread-visual';
import { ARTWORK, type Shape } from './artworkScenes.js';

export const ARTWORK_WIDTH = 600, ARTWORK_HEIGHT = 400;
const FIXED: Record<string, string> = { D: '#1f2a44', W: '#ffffff', S: '#f2c29b', G: '#cbd5e1', Y: '#f6b73c', R: '#e5484d', N: '#2fa36b' };
/** The light tint of the accent: the accent mixed into white. */
const tint = (accent: string) => `#${[1, 3, 5].map((at) => Math.round(255 - (255 - parseInt(accent.slice(at, at + 2), 16)) * 0.14).toString(16).padStart(2, '0')).join('')}`;
/** A colour on the page: the accent follows the look of the longread. */
export const pageColour = (letter: string) => letter === 'A' ? 'var(--color-primary)' : letter === 'L' ? 'color-mix(in srgb, var(--color-primary) 14%, #fff)' : FIXED[letter]!;

function element(shape: Shape, colour: (letter: string) => string) {
  if (shape[0] === 'r') return `<rect x="${shape[1]}" y="${shape[2]}" width="${shape[3]}" height="${shape[4]}" rx="${shape[6] ?? 0}" fill="${colour(shape[5])}"/>`;
  if (shape[0] === 'c') return `<circle cx="${shape[1]}" cy="${shape[2]}" r="${shape[3]}" fill="${colour(shape[4])}"/>`;
  if (shape[0] === 'p') return `<path d="${shape[1]}" fill="${colour(shape[2])}"/>`;
  return `<path d="${shape[1]}" fill="none" stroke="${colour(shape[2])}" stroke-width="${shape[3]}" stroke-linecap="round" stroke-linejoin="round"/>`;
}
/** The illustration as a file of its own, with an accent written into it. */
export function artworkSvg(id: ArtworkId, accent: string) {
  const colour = (letter: string) => letter === 'A' ? accent : letter === 'L' ? tint(accent) : FIXED[letter]!;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ARTWORK_WIDTH * 2}" height="${ARTWORK_HEIGHT * 2}" viewBox="0 0 ${ARTWORK_WIDTH} ${ARTWORK_HEIGHT}"><rect width="${ARTWORK_WIDTH}" height="${ARTWORK_HEIGHT}" fill="${colour('L')}"/>${ARTWORK[id].map((shape) => element(shape, colour)).join('')}</svg>`;
}

/** A picture file of an illustration, to go through the usual upload like any photo. */
export async function artworkFile(id: ArtworkId, accent: string): Promise<File> {
  const image = new Image();
  image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(artworkSvg(id, accent))}`;
  await image.decode();
  const canvas = document.createElement('canvas'); canvas.width = ARTWORK_WIDTH * 2; canvas.height = ARTWORK_HEIGHT * 2;
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('Unable to draw the illustration');
  return new File([blob], `${id}.png`, { type: 'image/png' });
}
