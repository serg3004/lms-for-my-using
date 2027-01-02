import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { addSpaceAdmin, createSpace, removeSpaceAdmin, SPACE_COLORS, updateSpace, type Space } from '../../shared/api/accounts.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Avatar, Badge, Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

function ColorPicker({ value, onChange, label }: { value: string; onChange: (color: string) => void; label: string }) {
  const colors: readonly string[] = SPACE_COLORS;
  return (
    <>
      <h4 className="sp-win__h">{label}</h4>
      <div aria-label={label} className="sp-sws" role="group">
        {(colors.includes(value) ? colors : [...colors, value]).map((color) => (
          <button aria-label={color} aria-pressed={value === color} className="sp-sw" key={color} onClick={() => onChange(color)} style={{ background: color }} type="button" />
        ))}
      </div>
    </>
  );
}

/** «Name and surname» and «E-mail» of an administrator, side by side. */
function AdminFields({ name, email, onName, onEmail }: { name: string; email: string; onName: (value: string) => void; onEmail: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="sp-win__pair">
      <label className="sp-win__lbl">{t('spaces.create.adminName')}<input maxLength={160} onChange={(event) => onName(event.target.value)} placeholder={t('spaces.create.adminNamePh')} type="text" value={name} /></label>
      <label className="sp-win__lbl">{t('spaces.create.adminEmail')}<input autoComplete="off" maxLength={320} onChange={(event) => onEmail(event.target.value)} placeholder={t('spaces.create.adminEmailPh')} type="email" value={email} /></label>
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
    <WindowFrame
      footer={<><Button onClick={onClose} type="button" variant="secondary">{t('spaces.create.cancel')}</Button><Button disabled={busy} form={`${id}-form`} type="submit">{t('spaces.create.submit')}</Button></>}
      onClose={onClose}
      open
      title={t('spaces.create.title')}
    >
      <form className="sp-win" id={`${id}-form`} noValidate onSubmit={(event) => void submit(event)}>
        <p>{t('spaces.create.intro')}</p>
        <label className="sp-win__lbl">{t('spaces.create.name')}<input maxLength={120} onChange={(event) => setName(event.target.value)} placeholder={t('spaces.create.namePh')} type="text" value={name} /></label>
        <ColorPicker label={t('spaces.create.color')} onChange={setColor} value={color} />
        <h4 className="sp-win__h">{t('spaces.create.admin')}</h4>
        <AdminFields email={adminEmail} name={adminName} onEmail={setAdminEmail} onName={setAdminName} />
        <p>{t('spaces.create.hint')}</p>
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
      </form>
    </WindowFrame>
  );
}

function AdminList({ admins, busy, onRemove }: { admins: Space['admins']; busy: boolean; onRemove: (adminId: string) => void }) {
  const { t } = useTranslation();
  if (admins.length === 0) return <p>{t('spaces.edit.noAdmins')}</p>;
  return (
    <ul className="sp-admins">
      {admins.map((admin) => (
        <li key={admin.id}>
          <Avatar decorative firstName={splitName(admin.name).firstName} lastName={splitName(admin.name).lastName} />
          <span><b>{admin.name}</b><small>{admin.email}</small></span>
          <Badge variant={admin.owner ? 'warning' : admin.invited ? 'info' : 'success'}>{t(admin.owner ? 'spaces.edit.badgeOwner' : admin.invited ? 'spaces.edit.badgeInvited' : 'spaces.edit.active')}</Badge>
          {admin.owner ? null : <button aria-label={t('spaces.edit.removeLabel', { name: admin.name })} className="sp-admins__remove" disabled={busy} onClick={() => onRemove(admin.id)} type="button"><LineIcon name="x" size={16} /></button>}
        </li>
      ))}
    </ul>
  );
}

/** One change of a space at a time, with what came of it shown under the form. */
function useSpaceSave(onChanged: () => void) {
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

  return { note, setNote, busy, run };
}

/** Name, colour and administrators of one space. The list refreshes after every change, so the window shows what the server has. */
export function EditSpaceDialog({ space, onClose, onChanged }: { space: Space; onClose: () => void; onChanged: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [name, setName] = useState(space.name);
  const [color, setColor] = useState(space.color);
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const { note, setNote, busy, run } = useSpaceSave(onChanged);

  const save = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() === '') { setNote({ kind: 'error', text: t('spaces.create.nameEmpty') }); return; }
    void run(() => updateSpace(space.id, { name: name.trim(), color }), t('spaces.edit.saveError'), t('spaces.edit.saved'));
  };

  const invite = async () => {
    if (adminEmail.trim() === '' || adminName.trim() === '') { setNote({ kind: 'error', text: t('spaces.edit.inviteError') }); return; }
    const ok = await run(() => addSpaceAdmin(space.id, { email: adminEmail.trim(), ...splitName(adminName) }), t('spaces.edit.inviteError'), t('spaces.edit.added'));
    if (ok) { setAdminEmail(''); setAdminName(''); }
  };

  return (
    <WindowFrame
      footer={<><Button onClick={onClose} type="button" variant="secondary">{t('spaces.edit.close')}</Button><Button disabled={busy} form={`${id}-form`} type="submit">{t('spaces.edit.save')}</Button></>}
      onClose={onClose}
      open
      title={t('spaces.edit.title')}
      wide
    >
      <form className="sp-win" id={`${id}-form`} noValidate onSubmit={save}>
        <label className="sp-win__lbl">{t('spaces.edit.name')}<input maxLength={120} onChange={(event) => setName(event.target.value)} type="text" value={name} /></label>
        <ColorPicker label={t('spaces.edit.color')} onChange={setColor} value={color} />
        <h4 className="sp-win__h">{t('spaces.edit.admins')}</h4>
        <AdminList admins={space.admins} busy={busy} onRemove={(adminId) => void run(() => removeSpaceAdmin(space.id, adminId), t('spaces.edit.removeError'))} />
        <h4 className="sp-win__h">{t('spaces.edit.addTitle')}</h4>
        <AdminFields email={adminEmail} name={adminName} onEmail={setAdminEmail} onName={setAdminName} />
        <div><Button disabled={busy} onClick={() => void invite()} size="sm" type="button" variant="secondary"><LineIcon name="userPlus" size={15} /> {t('spaces.edit.invite')}</Button></div>
        <p>{t('spaces.edit.rolesHint')}</p>
        {note ? <p className={`rp-note${note.kind === 'error' ? ' rp-note--error' : ''}`} role={note.kind === 'error' ? 'alert' : 'status'}>{note.text}</p> : null}
      </form>
    </WindowFrame>
  );
}
