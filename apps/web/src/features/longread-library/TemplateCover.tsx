import type { ArtworkId } from '@lms/shared/longread-visual';
import { artworkSvg } from '../longread-graphics/artwork.js';

/** The illustration of a ready-made template in its own colour; a template of the organization has a plain sign. */
export function TemplateCover({ art, accent = '', icon = '📄' }: { art?: ArtworkId; accent?: string; icon?: string }) {
  return art ? <img className="lr-template__cover" alt="" style={{ width: '4.5rem', height: '3rem' }} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(artworkSvg(art, accent))}`} />
    : <span className="lr-template__cover" aria-hidden="true">{icon}</span>;
}
