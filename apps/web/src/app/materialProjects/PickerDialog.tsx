import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { ItemKind, NewItem, RefType } from '../../shared/api/materialProjects.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { useLibraryPicks, type LibraryPick } from './useLibraryPicks.js';

const PICK_ORDER: readonly RefType[] = ['course', 'material', 'assessment', 'checklist', 'longread'];
const KIND_OF: Record<RefType, ItemKind> = { course: 'course', material: 'material', assessment: 'test', checklist: 'checklist', longread: 'longread' };
const key = (row: LibraryPick) => `${row.refType}:${row.id}`;

function PickGroups({ rows, chosen, onToggle }: { rows: LibraryPick[]; chosen: ReadonlySet<string>; onToggle: (row: LibraryPick, on: boolean) => void }) {
  const { t } = useTranslation();
  return (
    <div className="lr-pick">
      {PICK_ORDER.map((type) => {
        const group = rows.filter((row) => row.refType === type);
        if (group.length === 0) return null;
        return (
          <section key={type}>
            <h4 className="lr-h4">{t(`learn.lm.pick.${type}`)}</h4>
            {group.map((row) => (
              <label className="lr-ck" key={key(row)}>
                <input checked={chosen.has(key(row))} onChange={(event) => onToggle(row, event.target.checked)} type="checkbox" />
                <span>{row.title}</span>
              </label>
            ))}
          </section>
        );
      })}
    </div>
  );
}

/** «Добавить существующее»: the person ticks objects of the library and the project holds a link to each of them. */
export function PickerDialog({ open, onClose, onPick }: { open: boolean; onClose: () => void; onPick: (inputs: NewItem[]) => Promise<void> }) {
  const { t } = useTranslation();
  const { rows, failed, chosen, setChosen } = useLibraryPicks(open);
  const [busy, setBusy] = useState(false);

  const toggle = (row: LibraryPick, on: boolean) => setChosen((current) => { const next = new Set(current); if (on) next.add(key(row)); else next.delete(key(row)); return next; });

  async function add() {
    if (!rows || busy) return;
    if (chosen.size === 0) { onClose(); return; }
    setBusy(true);
    try { await onPick(rows.filter((row) => chosen.has(key(row))).map((row) => ({ kind: KIND_OF[row.refType], title: row.title, refType: row.refType, refId: row.id }))); } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} onClick={() => { void add(); }} type="button" variant="primary"><LineIcon name="plus" size={16} /> {t('learn.lm.addChosen')}</Button>
      </>}
      onClose={onClose} open={open} title={t('admin.mp.addExisting', 'Add existing')} wide
    >
      <p className="lr-msg">{t('learn.lm.pickNote')}</p>
      {failed && <p className="learner-quiz__submit-error" role="alert">{t('admin.mp.pickerError', 'Unable to read the library.')}</p>}
      {rows === null && !failed && <p className="lr-empty-s">{t('admin.mp.loading', 'Loading...')}</p>}
      {rows !== null && rows.length === 0 && !failed && <p className="lr-empty-s">{t('admin.mp.pickerEmpty', 'Nothing found in the library.')}</p>}
      <PickGroups chosen={chosen} onToggle={toggle} rows={rows ?? []} />
    </WindowFrame>
  );
}
