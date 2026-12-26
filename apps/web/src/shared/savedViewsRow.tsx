import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from './lineIcons.js';
import { useSavedViews } from './savedViews.js';
import { Button } from './ui.js';
import { WindowFrame } from './windowFrame.js';

/** The window «Сохранить вид» (reference `dlg-svnew`): the name under which the current search and filters are remembered. */
function SaveViewWindow({ section, onClose, onSave }: { section: string; onClose: () => void; onSave: (name: string) => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [missing, setMissing] = useState(false);
  function save() {
    if (!name.trim()) { setMissing(true); return; }
    onSave(name);
  }
  return (
    <WindowFrame
      footer={<><Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button><Button onClick={save} type="button">{t('common.save', 'Save')}</Button></>}
      onClose={onClose}
      open
      title={t('people.views.windowTitle')}
    >
      <p className="lr-msg">{t('people.views.windowText', { section })}</p>
      <form onSubmit={(event) => { event.preventDefault(); save(); }}>
        <label className="lr-lbl">{t('people.views.name')}
          <input aria-describedby={missing ? 'view-name-error' : undefined} aria-invalid={missing} autoFocus className="lr-input" onChange={(event) => { setName(event.target.value); setMissing(false); }} placeholder={t('people.views.namePlaceholder')} value={name} />
        </label>
        {missing ? <p className="lr-msg" id="view-name-error" role="alert">{t('people.views.nameRequired')}</p> : null}
      </form>
    </WindowFrame>
  );
}

/**
 * Stage 28.4: «Сохранённые виды: …  [+ Сохранить текущий вид]» above a list, as in the reference.
 * The state of the list (search, filters) is kept per list in this browser; a view is applied with one press and removed with the cross.
 */
export function SavedViewsRow<State>({ scope, section, state, onApply }: { scope: string; section: string; state: State; onApply: (state: State) => void }) {
  const { t } = useTranslation();
  const saved = useSavedViews<State>(scope);
  const [asking, setAsking] = useState(false);
  return (
    <div aria-label={t('common.views.label', 'Saved views')} className="saved-views" role="group">
      <small>{t('people.views.label')}</small>
      {saved.views.length === 0 ? <small>{t('people.views.none')}</small> : saved.views.map((view) => (
        <span className="saved-views__item" key={view.id}>
          <button onClick={() => onApply(view.state)} type="button">{view.name}</button>
          <button aria-label={t('common.views.remove', 'Delete view: {{name}}', { name: view.name })} onClick={() => saved.remove(view.id)} type="button"><LineIcon name="x" size={14} /></button>
        </span>
      ))}
      <Button onClick={() => setAsking(true)} size="sm" type="button" variant="secondary"><LineIcon name="plus" size={16} /> {t('people.views.save')}</Button>
      {asking ? <SaveViewWindow onClose={() => setAsking(false)} onSave={(name) => { saved.save(name, state); setAsking(false); }} section={section} /> : null}
    </div>
  );
}
