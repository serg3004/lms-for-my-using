import type { ReactNode } from 'react';

import { CourseCover } from '../../features/course-cover/CourseCover.js';
import type { CoverLook } from './useObjectCovers.js';

/** Stage 27.16: a card of the library of longreads, tests and checklists, the same look as a course card. */
export function LibraryItemCard({ href, title, cover, coverNode, status, menu, text, left, right }: {
  href: string; title: string; cover: CoverLook; /** An uploaded picture instead of the colour and icon. */ coverNode?: ReactNode; status?: string | null; menu?: ReactNode; text?: string | null; left?: ReactNode; right?: ReactNode;
}) {
  return <article className="course-card">
    <a aria-label={title} className="course-card__cover-link" href={href}>
      {coverNode ?? <CourseCover color={cover.color} height={110} icon={cover.icon} large />}
    </a>
    {status ? <span className="course-card__status">{status}</span> : null}
    {menu ? <div className="course-card__menu">{menu}</div> : null}
    <div className="course-card__body">
      <a className="course-card__title" href={href}>{title}</a>
      {text !== undefined ? <p className="course-card__text">{text || '\u00a0'}</p> : null}
      <div className="course-card__meta"><span>{left}</span><span>{right}</span></div>
    </div>
  </article>;
}
