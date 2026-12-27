import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { createRightsRole, editRightsRole, type RoleColumn, type RoleMatrix } from '../../shared/api/roleRights.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { DEFAULT_COLOR, SWATCHES, roleName } from './model.js';

export type RoleDialogMode = { kind: 'create' } | { kind: 'edit'; role: RoleColumn } | { kind: 'copy'; role: RoleColumn };

function ColorPicker({ color, onPick }: { color: string; onPick: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div aria-label={t('access.cards.form.color')} className="ac-field" role="group">
      <span>{t('access.cards.form.color')}</span>
      <div className="ac-swatches">
        {SWATCHES.map((swatch) => (
          <button aria-label={t('access.cards.form.colorOf', { color: swatch })} aria-pressed={color === swatch} className="ac-swatch" key={swatch} onClick={() => onPick(swatch)} style={{ background: swatch }} type="button">{color === swatch ? <LineIcon name="check" size={16} /> : null}</button>
        ))}
      </div>
    </div>
  );
}

/** «Создать роль», «Изменить роль», «Дублировать роль»: the name, the description, the colour and whose rights to start with. */
export function RoleDialog({ mode, roles, onClose, onSaved }: { mode: RoleDialogMode; roles: RoleColumn[]; onClose: () => void; onSaved: (matrix: RoleMatrix, message: string) => void }) {
  const { t } = useTranslation();
  const edited = mode.kind === 'edit' ? mode.role : null;
  const [name, setName] = useState(edited?.name ?? (mode.kind === 'copy' ? t('access.cards.form.copyName', { name: roleName(t, mode.role) }) : ''));
  const [text, setText] = useState(edited?.description ?? '');
  const [color, setColor] = useState(edited?.color ?? DEFAULT_COLOR);
  const [basedOn, setBasedOn] = useState(mode.kind === 'copy' ? mode.role.key : '');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const title = t(mode.kind === 'edit' ? 'access.cards.form.editTitle' : mode.kind === 'copy' ? 'access.cards.form.copyTitle' : 'access.cards.form.createTitle');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) { setError(t('access.cards.form.nameRequired')); return; }
    setBusy(true); setError('');
    const input = { name: name.trim(), description: text.trim() || null, color };
    try {
      const matrix = edited
        ? await editRightsRole(edited.key, { version: edited.version ?? 1, ...input })
        : await createRightsRole({ ...input, basedOn: basedOn || null });
      onSaved(matrix, t(edited ? 'access.cards.saved' : 'access.cards.created'));
    } catch (failure) {
      setError(t(failure instanceof ApiClientError && failure.status === 409 ? 'access.cards.form.nameTaken' : 'access.matrix.saveError'));
      setBusy(false);
    }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('access.cards.form.cancel')}</Button>
        <Button disabled={busy} form="ac-role-form" type="submit">{t(edited ? 'access.cards.form.save' : 'access.cards.form.create')}</Button>
      </>}
      onClose={onClose}
      open
      title={title}
    >
      <form className="ac-form" id="ac-role-form" noValidate onSubmit={(event) => { void submit(event); }}>
        <label className="ac-field">{t('access.cards.form.name')}<input maxLength={80} onChange={(event) => setName(event.target.value)} placeholder={t('access.cards.form.namePlaceholder')} value={name} /></label>
        <label className="ac-field">{t('access.cards.form.text')}<textarea maxLength={500} onChange={(event) => setText(event.target.value)} placeholder={t('access.cards.form.textPlaceholder')} rows={3} value={text} /></label>
        <ColorPicker color={color} onPick={setColor} />
        {edited ? null : (
          <label className="ac-field">{t('access.cards.form.basedOn')}
            <select onChange={(event) => setBasedOn(event.target.value)} value={basedOn}>
              <option value="">{t('access.cards.form.noRights')}</option>
              {roles.map((role) => <option key={role.key} value={role.key}>{roleName(t, role)}</option>)}
            </select>
          </label>
        )}
        {error ? <p className="admin-form__error" role="alert">{error}</p> : null}
      </form>
    </WindowFrame>
  );
}
