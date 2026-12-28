import { useTranslation } from 'react-i18next';

import { usePageActions } from '../../shared/shell/pageActions.js';
import type { EditorChapter } from '../longread-editor/model.js';
import { AutoBuildButton } from './AutoBuildButton.js';
import { FilmButton } from './film/FilmButton.js';

export type LongreadTools = {
  onTemplates: () => void;
  /** Sharing a file or a code: the author's own saved longread only. */
  onExport: () => void;
  exportable: string | null | undefined;
  saved: boolean;
};

/** «Video», «Auto build», «Templates» and «Export» in the head of a longread. */
export function LongreadHeadTools({ admin, title, chapters, onTemplates, onExport, exportable, saved }: LongreadTools & { admin: boolean; title: string; chapters: readonly EditorChapter[] }) {
  const { t } = useTranslation();
  const canExport = !!exportable && saved;
  usePageActions([
    { key: 'templates', label: t('studio.material.templates'), run: onTemplates },
    ...(canExport ? [{ key: 'export', label: t('studio.material.export'), run: onExport }] : []),
  ]);
  return <>
    <FilmButton title={title} chapters={chapters} />
    {admin && <AutoBuildButton title={title} chapters={chapters} />}
    <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" onClick={onTemplates}>{t('studio.material.templates')}</button>
    {exportable && <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" disabled={!saved} onClick={onExport}>{t('studio.material.export')}</button>}
  </>;
}
