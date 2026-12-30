import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { transferPeople } from '../../shared/api/organizationWorkspace.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { departmentOptions, personName } from './model.js';
import { useOrg } from './orgContext.js';

const SHOWN = 50;

/** The people who can be moved, with a search and marks. */
function PeoplePicker({ chosen, onToggle, into }: { chosen: ReadonlySet<string>; onToggle: (id: string) => void; /** The department people are being added to: its own people are not offered. */ into?: string }) {
  const { t } = useTranslation();
  const { index } = useOrg();
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  // An invited person who has not signed in yet can be placed too.
  const found = index.people.filter((person) => (person.status === 'active' || person.status === 'invited') && (!into || person.departmentId !== into) && (!wanted || personName(person).toLowerCase().includes(wanted))).slice(0, SHOWN);

  return (
    <>
      <label className="og-search" style={{ maxWidth: 'none' }}>
        <LineIcon name="search" size={18} />
        <input aria-label={t('org.transfer.find')} onChange={(event) => setQuery(event.target.value)} placeholder={t('org.transfer.find')} value={query} />
      </label>
      <div className="og-list">
        {found.map((person) => (
          <label className="og-check" key={person.id}>
            <input checked={chosen.has(person.id)} onChange={() => onToggle(person.id)} type="checkbox" />
            <span>{personName(person)} <small>{person.departmentId ? index.byId.get(person.departmentId)?.name : ''}</small></span>
          </label>
        ))}
      </div>
    </>
  );
}

/** «Перенос сотрудников»: where to, why and whom. With `into` it is «Добавить сотрудников» of that department. */
export function TransferDialog({ preselected, into, onClose }: { preselected: string[]; into?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { index, selectedId, act } = useOrg();
  const [target, setTarget] = useState(() => into ?? departmentOptions(index).find((option) => option.id !== selectedId)?.id ?? selectedId ?? '');
  const [note, setNote] = useState('');
  const [chosen, setChosen] = useState<Set<string>>(new Set(preselected));
  const [problem, setProblem] = useState<string | null>(null);
  const toggle = (id: string) => setChosen((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  async function move(event: FormEvent) {
    event.preventDefault();
    if (chosen.size === 0 || !target) { setProblem(t('org.transfer.choosePeople')); return; }
    let moved = 0;
    const done = await act(async () => {
      moved = (await transferPeople({ userIds: [...chosen], departmentId: target, ...(note.trim() ? { note: note.trim() } : {}) })).moved;
    }, t('org.transfer.done'));
    if (done && moved >= 0) onClose();
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button form="org-transfer" type="submit">{t(into ? 'org.transfer.add' : 'org.transfer.move')}</Button>
      </>}
      onClose={onClose}
      open
      title={t(into ? 'org.transfer.addTitle' : 'org.transfer.title')}
      wide
    >
      <form className="og-body og-flow" id="org-transfer" onSubmit={(event) => { void move(event); }} style={{ padding: 0 }}>
        <p className="og-msg">{t('org.transfer.lead')}</p>
        <div className="og-grid og-grid--two">
          <label className="og-field og-lbl">{t('org.transfer.where')}
            <select onChange={(event) => setTarget(event.target.value)} value={target}>
              {departmentOptions(index).map((option) => <option key={option.id} value={option.id}>{option.path}</option>)}
            </select>
          </label>
          <label className="og-field og-lbl">{t('org.transfer.reason')}<input maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder={t('org.transfer.reasonPlaceholder')} value={note} /></label>
        </div>
        <PeoplePicker chosen={chosen} into={into} onToggle={toggle} />
        <p className="og-msg">{t('org.transfer.chosen')} <b>{chosen.size}</b></p>
        {problem ? <p className="rp-note rp-note--error" role="alert">{problem}</p> : null}
      </form>
    </WindowFrame>
  );
}
