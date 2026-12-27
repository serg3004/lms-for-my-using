import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { commitOrgStructureImport, previewOrgStructureImport, type ImportKind, type ImportMode, type ImportPreview } from '../../shared/api/org-structure-admin.js';
import { Badge, Button } from '../../shared/ui.js';
import { useOrg } from './orgContext.js';

/** What the check of the file found, and the button that applies it. */
function PreviewResult({ preview, busy, onCommit }: { preview: ImportPreview; busy: boolean; onCommit: () => void }) {
  const { t } = useTranslation();
  return (
    <div aria-live="polite">
      <p>
        <Badge variant={preview.valid ? 'done' : 'overdue'}>
          {preview.valid ? t('admin.orgTools.previewValid', '{{count}} rows valid', { count: preview.rowCount }) : t('admin.orgTools.previewInvalid', '{{count}} validation errors', { count: preview.errors.length })}
        </Badge>
      </p>
      {preview.errors.length ? (
        <ul className="admin-form__error-list">
          {preview.errors.map((error, index) => <li key={index}>{t('admin.orgTools.previewErrorRow', 'Row {{row}}, {{field}}: {{message}}', { row: error.row, field: error.field, message: error.message })}</li>)}
        </ul>
      ) : null}
      {preview.token ? <Button disabled={busy} onClick={onCommit} type="button">{busy ? t('admin.orgTools.committing', 'Applying…') : t('admin.orgTools.commit', 'Commit validated import')}</Button> : null}
    </div>
  );
}

/** The choice of what the file holds and how to apply it. */
function ImportChoice({ kind, mode, onKind, onMode }: { kind: ImportKind; mode: ImportMode; onKind: (kind: ImportKind) => void; onMode: (mode: ImportMode) => void }) {
  const { t } = useTranslation();
  return (
    <div className="og-grid">
      <label className="og-field">{t('admin.orgTools.fieldKind', 'Import data')}
        <select onChange={(event) => onKind(event.target.value as ImportKind)} value={kind}>
          <option value="DEPARTMENTS">{t('admin.orgTools.kindDepartments', 'Departments')}</option>
          <option value="MEMBERSHIPS">{t('admin.orgTools.kindMemberships', 'Memberships')}</option>
        </select>
      </label>
      <label className="og-field">{t('admin.orgTools.fieldMode', 'Mode')}
        <select onChange={(event) => onMode(event.target.value as ImportMode)} value={mode}>
          <option value="CREATE_ONLY">{t('admin.orgTools.modeCreateOnly', 'Create only')}</option>
          <option value="UPSERT">{t('admin.orgTools.modeUpsert', 'Create or update')}</option>
        </select>
      </label>
    </div>
  );
}

/** The import of departments and memberships from a CSV file: check first, then apply. */
export function CsvImportCard({ onImported }: { onImported: () => void }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const [kind, setKind] = useState<ImportKind>('DEPARTMENTS');
  const [mode, setMode] = useState<ImportMode>('CREATE_ONLY');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ImportPreview | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  async function check(event: FormEvent) {
    event.preventDefault();
    if (!file) return;
    setBusy(true);
    setMessage(null);
    try {
      setPreview(await previewOrgStructureImport(file, kind, mode));
    } catch {
      setMessage({ tone: 'error', text: t('admin.orgTools.previewError', 'Unable to validate the CSV file.') });
    } finally {
      setBusy(false);
    }
  }

  async function commit() {
    if (!preview?.token) return;
    const token = preview.token;
    setBusy(true);
    let imported = 0;
    const done = await act(async () => { imported = (await commitOrgStructureImport(token)).imported; });
    setBusy(false);
    setMessage(done
      ? { tone: 'success', text: t('admin.orgTools.commitSuccess', '{{count}} rows imported.', { count: imported }) }
      : { tone: 'error', text: t('admin.orgTools.commitError', 'Import could not be committed. Preview again and resolve any conflicts.') });
    if (done) {
      setPreview(null);
      setFile(null);
      onImported();
    }
  }

  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{t('admin.orgTools.cardTitle', 'Organization structure import')}</h2><small>{t('admin.orgTools.cardSubtitle', 'CSV with departments, positions and managers')}</small></div></header>
      <form className="og-body" onSubmit={(event) => { void check(event); }}>
        <ImportChoice kind={kind} mode={mode} onKind={(next) => { setKind(next); setPreview(null); }} onMode={(next) => { setMode(next); setPreview(null); }} />
        <label className="og-field">{t('admin.orgTools.fieldFile', 'UTF-8 CSV file')}
          <input accept=".csv,text/csv" onChange={(event) => { setFile(event.target.files?.[0] ?? null); setPreview(null); }} required type="file" />
          <small className="og-muted">{t('admin.orgTools.fileHint', 'Maximum 5 MiB and 10,000 data rows.')}</small>
        </label>
        <div><Button disabled={busy || !file} type="submit" variant="secondary">{busy && !preview ? t('admin.orgTools.submitting', 'Validating…') : t('admin.orgTools.submit', 'Preview import')}</Button></div>
        {preview ? <PreviewResult busy={busy} onCommit={() => { void commit(); }} preview={preview} /> : null}
        {message ? <p className={message.tone === 'error' ? 'rp-note rp-note--error' : 'og-muted'} role="status">{message.text}</p> : null}
      </form>
    </section>
  );
}
