import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePageActions } from '../../shared/shell/pageActions.js';
import { Dialog } from '../../shared/ui.js';
import type { StudioTemplate } from './templates.js';

type Props<M> = {
  disabled: boolean;
  templates: (language: string) => Array<StudioTemplate<M>>;
  /** What is in the editor now, for the copy and the file. */
  current: () => M;
  read: (source: string) => M | null;
  /** Adds the material to the end of what is already there. */
  onAppend: (material: M) => Promise<void> | void;
  fileName: string;
};

/** «Templates» and «Export» of a studio editor: ready blocks, a copy of the material and loading one back. */
export function MaterialButtons<M>({ disabled, templates, current, read, onAppend, fileName }: Props<M>) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const [open, setOpen] = useState<'templates' | 'export' | null>(null);
  const [source, setSource] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  function openExport() { setSource(JSON.stringify(current(), null, 2)); setMessage(''); setOpen('export'); }
  usePageActions([
    { key: 'templates', label: t('studio.material.templates'), run: () => setOpen('templates') },
    { key: 'export', label: t('studio.material.export'), run: openExport },
  ]);

  async function append(material: M | null) {
    if (!material) { setMessage(t('studio.material.invalid')); return; }
    setBusy(true);
    try { await onAppend(material); setOpen(null); } catch { setMessage(t('studio.material.failed')); } finally { setBusy(false); }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([source], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `${fileName.replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'material'}.json`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const button = (label: string, onClick: () => void, off = false) => <button className="admin-btn admin-btn--secondary" type="button" disabled={off || busy} onClick={onClick}>{label}</button>;
  return <>
    <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" onClick={() => { setMessage(''); setOpen('templates'); }}>{t('studio.material.templates')}</button>
    <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" onClick={openExport}>{t('studio.material.export')}</button>
    {open && <Dialog className="studio-material" labelledBy={titleId} onClose={() => setOpen(null)} open>
      <h2 id={titleId}>{t(`studio.material.${open}`)}</h2>
      {open === 'templates' ? <>
        <p>{t('studio.material.templatesHint')}</p>
        <ul className="studio-templates">{templates(i18n.resolvedLanguage ?? i18n.language).map((template) => <li key={template.key}>
          <button type="button" disabled={disabled || busy} onClick={() => void append(template.material)}><strong>{template.name}</strong><small>{t('studio.material.count', { count: template.count })}</small></button>
        </li>)}</ul>
      </> : <>
        <p>{t('studio.material.exportHint')}</p>
        <textarea aria-label={t('studio.material.text')} rows={12} spellCheck={false} value={source} onChange={(event) => { setSource(event.target.value); setMessage(''); }} />
        <input type="file" accept=".json,application/json" aria-label={t('studio.material.file')} onChange={(event) => { void event.target.files?.[0]?.text().then(setSource); }} />
        <div className="studio-material-actions">
          {button(t('studio.material.copy'), () => { void navigator.clipboard?.writeText(source).then(() => setMessage(t('studio.material.copied'))); })}
          {button(t('studio.material.download'), download)}
          {button(t('studio.material.load'), () => void append(read(source)), disabled)}
        </div>
      </>}
      {message && <p role="status">{message}</p>}
      {button(t('longread.close'), () => setOpen(null))}
    </Dialog>}
  </>;
}
