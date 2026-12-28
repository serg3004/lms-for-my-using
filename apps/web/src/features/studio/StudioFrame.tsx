import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router-dom';

import { NavIcon, type NavIconName } from '../../shared/navIcons.js';
import { openSearch, usePageActions, type PageAction } from '../../shared/shell/pageActions.js';
import { ShellIcon } from '../../shared/shell/ShellIcon.js';
import { EmojiButton } from './EmojiButton.js';
import './studio.css';

type StudioKind = 'longread' | 'checklist' | 'test';

const kinds: Array<{ kind: StudioKind; icon: NavIconName; href: string; run: 'read' | 'execute' | 'pass' }> = [
  { kind: 'longread', icon: 'layers', href: '/admin/longreads', run: 'read' },
  { kind: 'checklist', icon: 'checklists', href: '/admin/checklists', run: 'execute' },
  { kind: 'test', icon: 'task', href: '/admin/assessments', run: 'pass' },
];

export type StudioFrameProps = {
  kind: StudioKind;
  /** The switch between the three libraries; off outside the administrator's cabinet. */
  switchable: boolean;
  back: ReactNode;
  name: string;
  /** Buttons of the first row: cover and icon, back to draft. */
  headActions?: ReactNode;
  /** Buttons of the dark bar: undo, redo, save state. */
  tools?: ReactNode;
  /** The reading mode: `active` while it is shown inside the editor, then «Редактор» leads back through `onEdit`. */
  run?: { onOpen: () => void; disabled?: boolean; describedBy?: string; active?: boolean; onEdit?: () => void };
  results?: string;
  title: ReactNode;
  status?: ReactNode;
  actions: ReactNode;
  /** What else the editor offers in «Search actions», next to the libraries and the modes. */
  commands?: PageAction[];
};

/** The head shared by the three editors of the studio: the way back, the kind of material and the modes. */
export function StudioFrame({ kind, switchable, back, name, headActions, tools, run, results, title, status, actions, commands = [] }: StudioFrameProps) {
  const { t } = useTranslation();
  const current = kinds.find((item) => item.kind === kind)!;
  const navigate = useNavigate();
  usePageActions([
    ...commands,
    ...(run && !run.disabled && !run.active ? [{ key: 'run', label: t(`studio.view.${current.run}`), run: run.onOpen }] : []),
    ...(run?.active && run.onEdit ? [{ key: 'edit', label: t('studio.view.edit'), run: run.onEdit }] : []),
    ...(results ? [{ key: 'results', label: t('studio.view.results'), run: () => navigate(results) }] : []),
    ...(switchable ? kinds.filter((item) => item.kind !== kind).map((item) => ({ key: item.kind, label: `${t('studio.open')}: ${t(`shell.entry.${item.kind}`)}`, run: () => navigate(item.href) })) : []),
  ]);
  return <header className="studio">
    <div className="studio-head">
      {back}
      <span className="studio-name"><NavIcon name={current.icon} /><bdi>{name}</bdi></span>
      {headActions && <div className="studio-head-actions">{headActions}</div>}
    </div>
    <div className="studio-bar">
      <span className="studio-brand">{t('studio.brand')}</span>
      {switchable && <nav className="studio-kinds" aria-label={t('studio.kindLabel')}>
        {kinds.map((item) => <Link key={item.kind} to={item.href} aria-current={item.kind === kind ? 'true' : undefined}>
          <NavIcon name={item.icon} /><span>{t(`shell.entry.${item.kind}`)}</span>
        </Link>)}
      </nav>}
      <div className="studio-tools">{tools}<button className="studio-search" type="button" aria-keyshortcuts="Control+K" onClick={openSearch}><ShellIcon name="search" /><span>{t('studio.search')}</span><kbd aria-hidden="true">Ctrl K</kbd></button></div>
    </div>
    <div className="studio-sub">
      <div className="studio-views" role="group" aria-label={t('studio.viewLabel')}>
        <button type="button" aria-pressed={run?.active ? 'false' : 'true'} onClick={run?.active ? run.onEdit : undefined}>{t('studio.view.edit')}</button>
        {run && <button type="button" aria-pressed={run.active ? 'true' : 'false'} disabled={run.disabled} aria-describedby={run.describedBy} onClick={run.onOpen}>{t(`studio.view.${current.run}`)}</button>}
        {results && <Link to={results}>{t('studio.view.results')}</Link>}
      </div>
      <div className="studio-title">{title}</div>
      {status}
      <div className="studio-actions">{!run?.active && <EmojiButton />}{actions}</div>
    </div>
  </header>;
}

/** The same switch at the top of a reading mode that fills the screen: the way back to the editor stays where it was. */
export function StudioModeBar({ kind, onEdit }: { kind: StudioKind; onEdit: () => void }) {
  const { t } = useTranslation();
  const current = kinds.find((item) => item.kind === kind)!;
  return <div className="studio-bar studio-mode">
    <span className="studio-brand">{t('studio.brand')}</span>
    <div className="studio-views" role="group" aria-label={t('studio.viewLabel')}>
      <button type="button" aria-pressed="false" onClick={onEdit}>{t('studio.view.edit')}</button>
      <button type="button" aria-pressed="true">{t(`studio.view.${current.run}`)}</button>
    </div>
  </div>;
}
