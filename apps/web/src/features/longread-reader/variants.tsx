import { MediaImage } from '../longread-files/Media.js';
import { RichText, plainText } from '../../shared/RichText.js';
import { blockAlign } from '@lms/shared/checklist-description';
import type { TextContent } from './model.js';

const MARKERS = ['check', 'arrow', 'star'], DIVIDERS = ['dots', 'wave', 'slant'];
const known = (value: unknown, allowed: string[]) => value === undefined || allowed.includes(value as string);

/** Alignment, list signs and the photo beside a quote: a value this version does not know fails the block, as other fields do. */
export function extrasValid(type: string, content: Record<string, unknown>): boolean {
  if (!['paragraph', 'heading', 'quote', 'note', 'list'].includes(type)) return true;
  if (content.align !== undefined && !blockAlign(content.align)) return false;
  if (content.photo && typeof (content.photo as { fileId?: unknown }).fileId !== 'string') return false;
  return type !== 'list' || known(content.marker, MARKERS);
}
export const dividerContent = (content: Record<string, unknown>) => (DIVIDERS.includes(content.style as string) ? content : {}) as { style?: 'dots' | 'wave' | 'slant' };

export const markerClass = (marker?: string) => marker && `lr-marker-${marker}`;
export const dividerClass = (style?: string) => style && `lr-divider-${style}`;

/** The line under a quote: who said it, with their photo when the author added one. */
export function QuoteAuthor({ content: { photo, caption = '' } }: { content: TextContent }) {
  if (!photo && !plainText(caption)) return null;
  return <footer className="lr-quote-author">{photo && <MediaImage image={{ fileId: photo.fileId, alt: '', decorative: true, caption: '', width: 100, align: 'start' }} />}<RichText value={caption} /></footer>;
}
