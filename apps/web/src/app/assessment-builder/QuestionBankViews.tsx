import { Button } from '../../shared/ui.js';
import { AssessmentEditorQuestions } from './AssessmentEditorQuestions.js';
import { newEditorQuestion } from './editorModel.js';
import { downloadBankTemplate, writeBank } from './questionBankData.js';
import type { useQuestionBank } from './useQuestionBank.js';

type State = ReturnType<typeof useQuestionBank>;
type Props = { state: State; label: (key: string) => string };
type Actions = Props & { assessmentId: string; disabled: boolean; changed: () => void };

/** Search, folders, new question, random sample and the workbook. */
export function BankToolbar({ state, label, assessmentId, disabled, changed }: Actions) {
  const { bank, busy, folderId, search, setSearch, setPage, setFolderId, setEditor, setEntryId, setUsage, run, reload, upload } = state;
  const { sampleSize, setSampleSize, newFolder, setNewFolder } = state;
  return (
    <>
      <label>{label('search')} <input value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} /></label>
      <label>{label('folder')} <select value={folderId} onChange={(event) => { setFolderId(event.target.value); setPage(1); setEditor([]); setUsage(undefined); }}>
        <option value="">{label('allFolders')}</option>
        {bank.folders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}
      </select></label>
      <label>{label('newFolder')} <input value={newFolder} maxLength={200} onChange={(event) => setNewFolder(event.target.value)} /></label>
      <Button type="button" disabled={busy || !newFolder.trim()} onClick={() => void run(async () => {
        const folder = await writeBank<{ id: string }>('/question-bank/folders', { name: newFolder.trim() });
        setNewFolder('');
        setFolderId(folder.id);
        reload();
      })}>{label('createFolder')}</Button>
      <Button type="button" disabled={!folderId || busy} onClick={() => { setEditor([newEditorQuestion()]); setEntryId(undefined); setUsage(undefined); }}>
        {label('newQuestion')}
      </Button>
      <label>{label('sampleSize')} <input type="number" min={1} max={100} value={sampleSize} onChange={(event) => setSampleSize(Number(event.target.value))} /></label>
      <Button type="button" disabled={!folderId || busy || disabled || sampleSize < 1 || sampleSize > 100} onClick={() => void run(async () => {
        await writeBank(`/assessments/${assessmentId}/question-bank-sample`, { folderId, size: sampleSize });
        changed();
      })}>{label('sample')}</Button>
      <Button type="button" onClick={() => void run(() => downloadBankTemplate(label))}>{label('template')}</Button>
      <label>{label('import')} <input type="file" accept=".xlsx" disabled={!folderId || busy} onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void run(() => upload(file));
      }} /></label>
    </>
  );
}

export function BankEntries({ state, label, assessmentId, disabled, changed }: Actions) {
  const { bank, busy, run, edit, page, setPage } = state;
  return (
    <>
      <ul>{bank.entries.map((entry) => <li key={entry.id}>
        {entry.title}{' '}
        <Button type="button" disabled={busy || disabled} onClick={() => void run(async () => {
          await writeBank(`/assessments/${assessmentId}/question-bank/${entry.id}`, {});
          changed();
        })}>{label('link')}</Button>{' '}
        <Button type="button" disabled={busy || disabled} onClick={() => edit(entry)}>{label('edit')}</Button>
      </li>)}</ul>
      {(bank.total ?? 0) > (bank.pageSize ?? 50) && <nav aria-label={label('pages')}>
        <Button type="button" disabled={page <= 1} onClick={() => setPage(page - 1)}>{label('previous')}</Button>{' '}
        <span>{page} / {Math.ceil((bank.total ?? 0) / (bank.pageSize ?? 50))}</span>{' '}
        <Button type="button" disabled={page * (bank.pageSize ?? 50) >= (bank.total ?? 0)} onClick={() => setPage(page + 1)}>{label('next')}</Button>
      </nav>}
    </>
  );
}

/** The question being written, with the list of places it is used in before an existing one is saved. */
export function BankEditor({ state, label, disabled }: Props & { disabled: boolean }) {
  const { editor, setEditor, usage, setUsage, busy, entryId, run, save } = state;
  if (editor.length === 0) return null;
  return (
    <>
        <AssessmentEditorQuestions questions={editor} onChange={(items) => { setEditor(items.slice(0, 1)); setUsage(undefined); }} onPreview={() => undefined} single />
        {usage && <div role="status">
          <p>{label('confirm')}</p>
          {(['assessments', 'courses', 'longreads'] as const).map((key) => <div key={key}>
            <strong>{label(key)} ({usage[key].length})</strong>
            <ul>{usage[key].map((item, index) => <li key={index}>{item.title}</li>)}</ul>
          </div>)}
        </div>}
        <Button type="button" disabled={busy || (Boolean(entryId) && disabled)} onClick={() => void run(save)}>
          {label(usage ? 'confirmSave' : 'save')}
        </Button>
        <Button type="button" onClick={() => { setEditor([]); setUsage(undefined); }}>{label('cancel')}</Button>
    </>
  );
}
