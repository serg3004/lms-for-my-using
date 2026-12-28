import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { renameLongread, type LongreadInfo } from '../../shared/api/longreads.js';
import { StatusBadge } from '../../shared/ui.js';
import type { useLongreadEditor } from '../longread-editor/useLongreadEditor.js';
import { LongreadHeadTools, type LongreadTools } from './LongreadHeadTools.js';
import { LongreadDraftButton } from './LongreadDraftButton.js';
import { StudioCoverButton } from './StudioCoverButton.js';
import { StudioFrame } from './StudioFrame.js';

type Editor = Pick<ReturnType<typeof useLongreadEditor>, 'status' | 'canUndo' | 'canRedo' | 'undo' | 'redo' | 'document'>;

type Props = {
  info: LongreadInfo | null;
  onInfo: (change: (info: LongreadInfo | null) => LongreadInfo | null) => void;
  base: string;
  back: string;
  title: string;
  target: string;
  canRename: boolean;
  editor: Editor;
  versionNumber: number | null;
  run: { onOpen: () => void; disabled: boolean };
  actions: ReactNode;
  tools: LongreadTools;
};

const danger = ['error', 'conflict', 'invalid'];

const history = (editor: Editor, t: (key: string) => string) => [
  ...(editor.canUndo ? [{ key: 'undo', label: t('longread.undo'), run: editor.undo }] : []),
  ...(editor.canRedo ? [{ key: 'redo', label: t('longread.redo'), run: editor.redo }] : []),
];

/** The studio head of a longread: its own name, cover and state around the shared frame. */
export function LongreadStudioHead({ info, onInfo, base, back, title, target, canRename, editor, versionNumber, run, actions, tools }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState(title);
  const [nameError, setNameError] = useState(false);
  function rename(current: LongreadInfo) {
    const next = name.trim();
    if (!next) { setName(current.title); return; }
    if (next === current.title) return;
    void renameLongread(current.id, next)
      .then((renamed) => { onInfo((value) => value && { ...value, title: renamed.title }); setName(renamed.title); })
      .catch(() => setNameError(true));
  }
  return <StudioFrame kind="longread" switchable={base === '/admin'} name={info ? name : title} commands={history(editor, t)}
    back={<Link className="admin-btn admin-btn--secondary" to={info ? `${base}/longreads` : back}>← {t(info ? 'studio.toList' : 'longread.back')}</Link>}
    headActions={info && <>
      <StudioCoverButton type="longread" id={info.id} name={info.title} />
      {info.published && <LongreadDraftButton target={target} onDone={() => onInfo((value) => value && { ...value, published: false })} />}
    </>}
    tools={<>
      <span className="lr-save-status" role="status" aria-live="polite"><StatusBadge tone={editor.status === 'saved' ? 'success' : danger.includes(editor.status) ? 'danger' : 'neutral'}>{t(`longread.states.${editor.status}`)}</StatusBadge></span>
      <button className="ds-button ds-button--text ds-button--icon" type="button" aria-label={t('longread.undo')} title={t('longread.undo')} disabled={!editor.canUndo} onClick={editor.undo}>↶</button>
      <button className="ds-button ds-button--text ds-button--icon" type="button" aria-label={t('longread.redo')} title={t('longread.redo')} disabled={!editor.canRedo} onClick={editor.redo}>↷</button>
    </>}
    run={run}
    results={info ? `${base}/longreads/${info.id}/analytics` : undefined}
    title={<h1 className="lr-title">{info && canRename
      ? <input aria-label={t('longreadPanel.titleLabel')} aria-invalid={nameError || !name.trim()} maxLength={200} value={name}
        onChange={(event) => { setName(event.target.value); setNameError(false); }} onBlur={() => rename(info)} />
      : title}</h1>}
    status={<StatusBadge tone="neutral">{versionNumber ? t('longreadPanel.draftVersion', { version: versionNumber }) : t('longreadPanel.draft')}</StatusBadge>}
    actions={<><LongreadHeadTools {...tools} admin={base === '/admin'} title={title} chapters={editor.document.chapters} />{actions}</>} />;
}
