import { MediaImage } from '../longread-files/Media.js';
import type { readMotion } from '../longread-motion/model.js';

/** A cover picture; with parallax on it is wrapped so that it can move. */
export function CoverImage({ image, motion }: { image: Parameters<typeof MediaImage>[0]['image']; motion: ReturnType<typeof readMotion> }) {
  return motion?.enabled && motion.parallax ? <div data-lr-parallax=""><MediaImage image={image} /></div> : <MediaImage image={image} />;
}
