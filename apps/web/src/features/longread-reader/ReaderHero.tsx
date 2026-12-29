import type { HTMLAttributes, ReactNode, Ref } from 'react';
import { safeImage } from './model.js';

type Picture = Parameters<typeof safeImage>[0];

/** The picture at the top of the page: the cover of the longread, else of the chapter. */
export const heroImage = (longread: Picture, chapter: Picture) => safeImage(longread) ? longread : safeImage(chapter) ? chapter : null;

/** The top of the page: a big picture with the number and the name of the chapter. */
export function ReaderHero({ picture, eyebrow, title, titleId, titleRef, keys, ...handlers }: {
  picture: ReactNode; eyebrow: string; title: string; titleId: string; titleRef: Ref<HTMLHeadingElement>; keys?: string;
} & Pick<HTMLAttributes<HTMLDivElement>, 'onKeyDown' | 'onTouchStart' | 'onTouchEnd' | 'onTouchCancel'>) {
  return <div className={picture ? 'lr-reader-banner lr-has-cover' : 'lr-reader-banner'} {...handlers}>
    {picture}
    <p className="lr-reader-eyebrow" aria-hidden="true">{eyebrow}</p>
    <h2 ref={titleRef} id={titleId} data-chapter-title tabIndex={-1} aria-keyshortcuts={keys}>{title}</h2>
  </div>;
}
