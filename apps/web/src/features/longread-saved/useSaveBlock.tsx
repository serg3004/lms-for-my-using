import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { Dialog } from '../../shared/ui.js';
import { saveBlock } from './api.js';

const reasons: Record<string, string> = { longread_saved_block_test: 'test', longread_saved_block_file: 'file', longread_saved_blocks_limit: 'limit' };

/** «Save to my blocks»: asks for a name and keeps the block as the server has it now. */
export function useSaveBlock(longreadId: string | null | undefined) {
  const [target, setTarget] = useState<{ blockId: string; name: string } | null>(null);
  return {
    open: (blockId: string, name: string) => setTarget({ blockId, name }),
    dialog: target && longreadId ? <SaveDialog longreadId={longreadId} {...target} onClose={() => setTarget(null)} /> : null,
  };
}

function SaveDialog({ longreadId, blockId, name: suggested, onClose }: { longreadId: string; blockId: string; name: string; onClose: () => void }) {
  const { t } = useTranslation(), id = useId();
  const [name, setName] = useState(suggested.slice(0, 120));
  const [busy, setBusy] = useState(false), [done, setDone] = useState(false), [problem, setProblem] = useState('');
  function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setProblem('');
    void saveBlock(longreadId, blockId, name.trim()).then(() => setDone(true), (cause: unknown) => {
      const code = cause instanceof ApiClientError ? reasons[cause.details[0]?.code ?? ''] : undefined;
      setProblem(t(`longreadSaved.errors.${code ?? 'other'}`));
    }).finally(() => setBusy(false));
  }
  return <Dialog open onClose={onClose} labelledBy={`${id}-title`} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id={`${id}-title`}>{t('longreadSaved.save')}</h2>
      <button className="admin-dialog__close" type="button" aria-label={t('common.close', 'Close')} onClick={onClose}>✕</button>
    </div>
    <form style={{ display: 'grid', gap: 12, padding: 16 }} onSubmit={submit}>
      {done ? <p role="status">{t('longreadSaved.saved')}</p> : <>
        <label htmlFor={`${id}-name`}>{t('longreadSaved.name')}</label>
        <input id={`${id}-name`} value={name} maxLength={120} onChange={(event) => setName(event.target.value)} />
        {problem && <p role="alert">{problem}</p>}
        <button type="submit" className="admin-btn admin-btn--primary" disabled={busy || !name.trim()}>{t('longreadSaved.confirm')}</button>
      </>}
    </form>
  </Dialog>;
}
