import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { addSpaceAdmin, createSpace, removeSpaceAdmin, SPACE_COLORS, updateSpace, type Space } from '../../shared/api/accounts.js';
import { Button, Dialog } from '../../shared/ui.js';

function ColorPicker({ value, onChange, label }: { value: string; onChange: (color: string) => void; label: string }) {
  return (
    <div className="rp-field">
      <span>{label}</span>
      <div className="lk-row">
        {SPACE_COLORS.map((color) => (
          <button aria-label={color} aria-pressed={value === color} className="lk-pick lk-pick--round" key={color} onClick={() => onChange(color)} style={{ background: color }} type="button" />
        ))}
      </div>
    </div>
  );
}

/** Splits «First Last» into the two names the invitation needs; one word is used for both. */
function splitName(text: string): { firstName: string; lastName: string } {
  const [first = '', ...rest] = text.trim().split(/\s+/);
  return { firstName: first, lastName: rest.join(' ') || first };
}

export function NewSpaceDialog({ onClose, onCreated, nextColor }: { onClose: () => void; onCreated: () => void; nextColor: string }) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState('');
  const [color, setColor] = useState(nextColor);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (name.trim() === '') { setError(t('spaces.create.nameEmpty')); return; }
    setBusy(true);
    setError(null);
    try {
      const created = await createSpace({ name: name.trim(), color });
      if (adminEmail.trim() !== '' && adminName.trim() !== '') await addSpaceAdmin(created.id, { email: adminEmail.trim(), ...splitName(adminName) });
      onCreated();
    } catch {
      setError(t('spaces.create.error'));
      setBusy(false);
    }
  }

  return (
    <Dialog className="sp-dlg" labelledBy={`${id}-title`} onClose={onClose} open>
      <form noValidate onSubmit={(event) => void submit(event)}>
        <header className="acct-dlg__head"><h2 id={`${id}-title`}>{t('spaces.create.title')}</h2></header>
        <div className="sp-form sp-dlg__body">
          <p className="hm-muted">{t('spaces.create.intro')}</p>
          <label className="rp-field">
            <span>{t('spaces.create.name')}</span>
            <input maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={t('spaces.create.namePh')} type="text" value={name} />
          </label>
          <ColorPicker label={t('spaces.create.color')} onChange={setColor} value={color} />
          <h3>{t('spaces.create.admin')}</h3>
          <div className="sp-dlg__pair">
            <label className="rp-field"><span>{t('spaces.create.adminName')}</span><input maxLength={160} onChange={(event) => setAdminName(event.target.value)} placeholder={t('spaces.create.adminNamePh')} type="text" value={adminName} /></label>
            <label className="rp-field"><span>{t('spaces.create.adminEmail')}</span><input autoComplete="off" maxLength={320} onChange={(event) => setAdminEmail(event.target.value)} placeholder={t('spaces.create.adminEmailPh')} type="email" value={adminEmail} /></label>
          </div>
          <p className="hm-muted">{t('spaces.create.hint')}</p>
          {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
        </div>
        <footer className="acct-dlg__foot acct-dlg__foot--end">
          <Button onClick={onClose} type="button" variant="secondary">{t('spaces.create.cancel')}</Button>
          <Button disabled={busy} type="submit">{t('spaces.create.submit')}</Button>
        </footer>
      </form>
    </Dialog>
  );
}

/** Name, colour and administrators of one space. The list refreshes after every change, so the window shows what the server has. */
export function EditSpaceDialog({ space, onClose, onChanged }: { space: Space; onClose: () => void; onChanged: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState(space.name);
  const [color, setColor] = useState(space.color);
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(action: () => Promise<unknown>, failure: string, success?: string) {
    if (busy) return false;
    setBusy(true);
    setNote(null);
    try {
      await action();
      setNote(success ? { kind: 'ok', text: success } : null);
      onChanged();
      return true;
    } catch {
      setNote({ kind: 'error', text: failure });
      return false;
    } finally {
      setBusy(false);
    }
  }

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') { setNote({ kind: 'error', text: t('spaces.create.nameEmpty') }); return; }
    void run(() => updateSpace(space.id, { name: name.trim(), color }), t('spaces.edit.saveError'), t('spaces.edit.saved'));
  };

  const invite = async (event: FormEvent) => {
    event.preventDefault();
    if (email.trim() === '' || firstName.trim() === '' || lastName.trim() === '') { setNote({ kind: 'error', text: t('spaces.edit.inviteError') }); return; }
    const ok = await run(() => addSpaceAdmin(space.id, { email: email.trim(), firstName: firstName.trim(), lastName: lastName.trim() }), t('spaces.edit.inviteError'));
    if (ok) { setEmail(''); setFirstName(''); setLastName(''); }
  };

  return (
    <Dialog labelledBy={`${id}-title`} onClose={onClose} open>
      <div className="sp-form">
        <h2 id={`${id}-title`}>{t('spaces.edit.title', { name: space.name })}</h2>
        <form className="sp-form" noValidate onSubmit={save}>
          <label className="rp-field">
            <span>{t('spaces.edit.name')}</span>
            <input maxLength={120} onChange={(event) => setName(event.target.value)} type="text" value={name} />
          </label>
          <ColorPicker label={t('spaces.edit.color')} onChange={setColor} value={color} />
          <div className="hm-actions"><Button disabled={busy} type="submit">{t('spaces.edit.save')}</Button></div>
        </form>

        <h3>{t('spaces.edit.admins')}</h3>
        {space.admins.length === 0 ? <p className="hm-muted">{t('spaces.edit.noAdmins')}</p> : (
          <ul className="wp-target">
            {space.admins.map((admin) => (
              <li className="hm-actions" key={admin.id}>
                <span><b>{admin.name}</b> <small className="hm-muted">{admin.email}{admin.owner ? ` · ${t('spaces.ownerMark')}` : ''}{admin.invited ? ` · ${t('spaces.invited')}` : ''}</small></span>
                {admin.owner ? null : <Button aria-label={t('spaces.edit.removeLabel', { name: admin.name })} disabled={busy} onClick={() => void run(() => removeSpaceAdmin(space.id, admin.id), t('spaces.edit.removeError'))} type="button" variant="ghost">{t('spaces.edit.remove')}</Button>}
              </li>
            ))}
          </ul>
        )}

        <form className="sp-form" noValidate onSubmit={(event) => void invite(event)}>
          <h3>{t('spaces.edit.addTitle')}</h3>
          <label className="rp-field"><span>{t('spaces.edit.email')}</span><input autoComplete="off" maxLength={320} onChange={(event) => setEmail(event.target.value)} type="email" value={email} /></label>
          <label className="rp-field"><span>{t('spaces.edit.firstName')}</span><input maxLength={80} onChange={(event) => setFirstName(event.target.value)} type="text" value={firstName} /></label>
          <label className="rp-field"><span>{t('spaces.edit.lastName')}</span><input maxLength={80} onChange={(event) => setLastName(event.target.value)} type="text" value={lastName} /></label>
          <p className="hm-muted">{t('spaces.edit.inviteHint')}</p>
          <div className="hm-actions"><Button disabled={busy} type="submit" variant="secondary">{t('spaces.edit.invite')}</Button></div>
        </form>

        {note ? <p className={`rp-note${note.kind === 'error' ? ' rp-note--error' : ''}`} role={note.kind === 'error' ? 'alert' : 'status'}>{note.text}</p> : null}
        <div className="hm-actions"><Button onClick={onClose} type="button" variant="ghost">{t('spaces.edit.close')}</Button></div>
      </div>
    </Dialog>
  );
}
