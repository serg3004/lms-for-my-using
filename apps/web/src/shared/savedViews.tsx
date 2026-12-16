import { useState } from 'react';
import { useTranslation } from 'react-i18next';

/** A saved view of a list: its name and the state the list was in (filters, sort, columns). */
export type SavedView<State> = { id: string; name: string; state: State };

const KEY_PREFIX = 'lms.views.';
const MAX_VIEWS = 20;

function read<State>(scope: string): SavedView<State>[] {
  try {
    const raw = JSON.parse(localStorage.getItem(`${KEY_PREFIX}${scope}`) ?? '[]') as unknown;
    if (!Array.isArray(raw)) return [];
    return raw.filter((item): item is SavedView<State> => !!item && typeof item === 'object' && typeof (item as SavedView<State>).id === 'string' && typeof (item as SavedView<State>).name === 'string');
  } catch {
    return [];
  }
}

/** Views are kept per list (`scope`) in this browser; storage may be blocked, so every access is guarded. */
export function useSavedViews<State>(scope: string) {
  const [views, setViews] = useState<SavedView<State>[]>(() => read<State>(scope));
  function persist(next: SavedView<State>[]) {
    setViews(next);
    try { localStorage.setItem(`${KEY_PREFIX}${scope}`, JSON.stringify(next)); } catch { /* the view just is not remembered */ }
  }
  return {
    views,
    save(name: string, state: State) {
      const clean = name.trim();
      if (!clean) return;
      const existing = views.find((view) => view.name.toLowerCase() === clean.toLowerCase());
      const next = existing
        ? views.map((view) => (view.id === existing.id ? { ...view, state } : view))
        : [...views, { id: `v${Date.now().toString(36)}${views.length}`, name: clean, state }].slice(-MAX_VIEWS);
      persist(next);
    },
    remove(id: string) { persist(views.filter((view) => view.id !== id)); },
  };
}

type SavedViewsBarProps<State> = {
  views: readonly SavedView<State>[];
  onApply: (state: State) => void;
  onSave: (name: string) => void;
  onRemove: (id: string) => void;
};

/** The row of saved views above a list: apply one, save the current state under a name, delete one. */
export function SavedViewsBar<State>({ views, onApply, onSave, onRemove }: SavedViewsBarProps<State>) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  return (
    <div aria-label={t('common.views.label', 'Saved views')} className="saved-views" role="group">
      {views.map((view) => (
        <span className="saved-views__item" key={view.id}>
          <button onClick={() => onApply(view.state)} type="button">{view.name}</button>
          <button aria-label={t('common.views.remove', 'Delete view: {{name}}', { name: view.name })} onClick={() => onRemove(view.id)} type="button">×</button>
        </span>
      ))}
      <form className="saved-views__form" onSubmit={(event) => { event.preventDefault(); onSave(name); setName(''); }}>
        <input aria-label={t('common.views.name', 'View name')} onChange={(event) => setName(event.target.value)} placeholder={t('common.views.name', 'View name')} value={name} />
        <button disabled={!name.trim()} type="submit">{t('common.views.save', 'Save view')}</button>
      </form>
    </div>
  );
}
