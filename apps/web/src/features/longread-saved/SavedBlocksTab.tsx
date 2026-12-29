import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { EditorBlock } from '../longread-editor/model.js';
import { deleteSavedBlock, listSavedBlocks, takeSavedBlock, type SavedBlockInfo } from './api.js';

/** «Мои блоки» in the add window: what authors kept for reuse, inserted with one press. */
export function SavedBlocksTab({ longreadId, room, onInsert }: { longreadId: string; room: number; onInsert: (block: EditorBlock) => void }) {
  const { t } = useTranslation();
  const [items, setItems] = useState<SavedBlockInfo[] | null>(null);
  const [problem, setProblem] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => {
    let current = true;
    void listSavedBlocks().then((list) => { if (current) setItems(list); }, () => { if (current) setProblem(t('longreadSaved.loadFailed')); });
    return () => { current = false; };
  }, [t]);

  function insert(item: SavedBlockInfo) {
    setBusy(true); setProblem('');
    void takeSavedBlock(longreadId, item.id)
      .then((block) => onInsert({ key: crypto.randomUUID(), type: block.type, schemaVersion: block.schemaVersion, title: block.title, hidden: false, content: block.content, ...(block.settings ? { settings: block.settings } : {}) }),
        () => setProblem(t('longreadSaved.insertFailed')))
      .finally(() => setBusy(false));
  }
  function remove(id: string) {
    setBusy(true); setProblem('');
    void deleteSavedBlock(id).then(setItems, () => setProblem(t('longreadSaved.deleteFailed'))).finally(() => setBusy(false));
  }

  return <>
    <p>{t('longreadSaved.help')}</p>
    {problem && <p role="alert">{problem}</p>}
    {busy && <p role="status">{t('longreadSaved.working')}</p>}
    {items && !items.length && <p>{t('longreadSaved.empty')}</p>}
    <ul style={{ display: 'grid', gap: 8, padding: 0, listStyle: 'none' }}>{items?.map((item) => <li key={item.id} className="admin-card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, padding: 12 }}>
      <span style={{ flex: '1 1 200px', minWidth: 0, overflowWrap: 'anywhere' }}><strong>{item.name}</strong><br /><small>{t(`longread.types.${item.type}`)}{item.author && ` · ${item.author}`}</small></span>
      <button type="button" className="admin-btn admin-btn--primary" disabled={busy || room < 1} aria-label={t('longreadSaved.insertNamed', { name: item.name })} onClick={() => insert(item)}>{t('longreadSaved.insert')}</button>
      {item.canDelete && <button type="button" className="admin-btn admin-btn--secondary" disabled={busy} aria-label={t('longreadSaved.deleteNamed', { name: item.name })} onClick={() => remove(item.id)}>{t('longreadSaved.delete')}</button>}
    </li>)}</ul>
  </>;
}
