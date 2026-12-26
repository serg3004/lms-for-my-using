import { useCallback, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import {
  addObjectComment, deleteObjectComment, getObjectAccess, listAccessCandidates, listObjectComments, listObjectHistory, setObjectAccess,
  type AccessCandidate, type AccessLevel, type AccessMember, type HistoryRow, type ObjectComment, type ObjectType,
} from '../api/objectAccess.js';
import { useOptionalSession } from '../session.js';
import { Button } from '../ui.js';
import { Segmented } from '../learning.js';
import { WindowFrame } from '../windowFrame.js';
import { LineIcon } from '../lineIcons.js';

type Kind = 'access' | 'comments' | 'history';
export type Target = { kind: Kind; type: ObjectType; id: string; title: string };

/** The chosen people with the level of each («Can open» / «Can change») and a button to take one out. */
function AccessMembers({ members, onChange, readOnly }: { members: AccessMember[]; onChange: (next: AccessMember[]) => void; readOnly: boolean }) {
  const { t } = useTranslation();
  if (members.length === 0) return <p className="td-meta">{t('objectDialogs.access.noMembers', 'Nobody is chosen yet: only administrators will see the object.')}</p>;
  return (
    <ul className="obj-access__list">
      {members.map((member) => <li key={member.userId}>
        <span>{member.name}<small>{member.email}</small></span>
        <select aria-label={t('objectDialogs.access.levelOf', 'Level: {{name}}', { name: member.name })} disabled={readOnly} onChange={(event) => { const level = event.target.value as AccessLevel; onChange(members.map((row) => row.userId === member.userId ? { ...row, level } : row)); }} value={member.level}>
          <option value="view">{t('objectDialogs.access.view', 'Can open')}</option>
          <option value="edit">{t('objectDialogs.access.edit', 'Can change')}</option>
        </select>
        <button aria-label={t('objectDialogs.access.remove', 'Remove: {{name}}', { name: member.name })} disabled={readOnly} onClick={() => onChange(members.filter((row) => row.userId !== member.userId))} type="button">×</button>
      </li>)}
    </ul>
  );
}

/** «Доступ к объекту»: by default everybody who may use the section; or only chosen people, each at «view» or «edit». */
export function ObjectAccessDialog({ type, id, onClose }: { type: ObjectType; id: string; title?: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<'all' | 'selected'>('all');
  const [members, setMembers] = useState<AccessMember[]>([]);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [found, setFound] = useState<AccessCandidate[]>([]);
  const [readOnly, setReadOnly] = useState(false);

  useEffect(() => {
    let live = true;
    getObjectAccess(type, id)
      .then((access) => { if (!live) return; setMode(access.mode); setMembers(access.members); setReadOnly(access.level !== 'edit'); setState('ready'); })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [type, id]);

  useEffect(() => {
    if (mode !== 'selected' || search.trim().length < 1) { setFound([]); return; }
    let live = true;
    const timer = window.setTimeout(() => {
      listAccessCandidates(search.trim()).then((rows) => { if (live) setFound(rows.filter((row) => !members.some((member) => member.userId === row.id))); }).catch(() => { if (live) setFound([]); });
    }, 200);
    return () => { live = false; window.clearTimeout(timer); };
  }, [search, mode, members]);

  async function save() {
    setSaving(true);
    setProblem(null);
    try {
      await setObjectAccess(type, id, { mode, members: members.map((member) => ({ userId: member.userId, level: member.level })) });
      onClose();
    } catch {
      setProblem(t('objectDialogs.saveError', 'Unable to save. Try again later.'));
    } finally {
      setSaving(false);
    }
  }

  return (
    <WindowFrame
      footer={<Button disabled={saving || state !== 'ready' || readOnly} onClick={() => { void save(); }} type="button">{t('objectDialogs.done', 'Done')}</Button>}
      onClose={onClose}
      open
      title={t('objectDialogs.access.title', 'Access to the object')}
      wide
    >
      {state === 'loading' && <p className="lr-msg" role="status">{t('objectDialogs.loading', 'Loading…')}</p>}
      {state === 'error' && <p className="lr-msg" role="alert">{t('objectDialogs.loadError', 'Unable to load.')}</p>}
      {state === 'ready' && <>
        <p className="lr-msg">{t('objectDialogs.access.hint', 'By default the object is open to everybody who may use this section. You can limit it to chosen people.')}</p>
        <Segmented
          label={t('objectDialogs.access.title', 'Access to the object')}
          onChange={(next) => { if (!readOnly) setMode(next); }}
          options={[{ value: 'all', label: t('objectDialogs.access.all', 'Everybody who may use the section') }, { value: 'selected', label: t('objectDialogs.access.selected', 'Only chosen people') }]}
          value={mode}
        />
        {mode === 'selected' && <div className="obj-access">
          <label className="rp-field">{t('objectDialogs.access.add', 'Add a person')}
            <input disabled={readOnly} onChange={(event) => setSearch(event.target.value)} placeholder={t('objectDialogs.access.searchHint', 'Name or e-mail')} type="text" value={search} />
          </label>
          {found.length > 0 && <ul className="obj-access__found">
            {found.map((row) => <li key={row.id}><button onClick={() => { setMembers((current) => [...current, { userId: row.id, name: row.name, email: row.email, level: 'view' }]); setSearch(''); }} type="button">{row.name}<small>{row.email}</small></button></li>)}
          </ul>}
          <AccessMembers members={members} onChange={setMembers} readOnly={readOnly} />
        </div>}
        {readOnly && <p className="td-meta">{t('objectDialogs.access.readOnly', 'You may open this object, but only people with the right to change it can change the access.')}</p>}
        {problem && <p role="alert">{problem}</p>}
      </>}
    </WindowFrame>
  );
}

/** «Обсуждение»: notes under an object, for the people who work on it. */
export function ObjectCommentsDialog({ type, id, onClose }: { type: ObjectType; id: string; title?: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const field = useRef<HTMLTextAreaElement>(null);
  const [rows, setRows] = useState<ObjectComment[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(() => listObjectComments(type, id).then(setRows).catch(() => setFailed(true)), [type, id]);
  useEffect(() => { void load(); }, [load]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setProblem(null);
    try { await addObjectComment(type, id, text.trim()); setText(''); await load(); } catch { setProblem(t('objectDialogs.saveError', 'Unable to save. Try again later.')); } finally { setBusy(false); }
  }

  return (
    <WindowFrame
      footer={<Button onClick={onClose} type="button" variant="secondary">{t('objectDialogs.close', 'Close')}</Button>}
      initialFocusRef={field}
      onClose={onClose}
      open
      title={t('objectDialogs.comments.title', 'Comments')}
      wide
    >
      {failed && <p className="lr-msg" role="alert">{t('objectDialogs.loadError', 'Unable to load.')}</p>}
      {rows === null && !failed && <p className="lr-msg" role="status">{t('objectDialogs.loading', 'Loading…')}</p>}
      {rows !== null && rows.length === 0 && <p className="lr-empty-s">{t('objectDialogs.comments.empty', 'No comments yet. Write the first one.')}</p>}
      {rows !== null && rows.length > 0 && <ul className="obj-comments">
        {rows.map((row) => <li key={row.id}>
          <div className="obj-comments__head"><strong>{row.author}</strong><time dateTime={row.createdAt}>{new Date(row.createdAt).toLocaleString(i18n.language)}</time></div>
          <p>{row.body}</p>
          {row.mine && <button className="obj-comments__delete" onClick={() => { void deleteObjectComment(row.id).then(load).catch(() => setProblem(t('objectDialogs.saveError', 'Unable to save. Try again later.'))); }} type="button">{t('common.delete', 'Delete')}</button>}
        </li>)}
      </ul>}
      <form onSubmit={(event) => { void send(event); }}>
        <div className="lr-field" style={{ marginTop: 12 }}>
          <label htmlFor="obj-comment-text">{t('objectDialogs.comments.new', 'New comment')}</label>
          <textarea className="lr-input" id="obj-comment-text" maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder={t('objectDialogs.comments.placeholder', 'What needs fixing or clarifying')} ref={field} rows={3} value={text} />
        </div>
        {problem && <p role="alert">{problem}</p>}
        <Button disabled={busy} type="submit"><LineIcon name="send" size={16} />{t('objectDialogs.comments.send', 'Send')}</Button>
      </form>
    </WindowFrame>
  );
}

const verbs = ['created', 'updated', 'deleted', 'archived', 'restored', 'published', 'attached', 'detached'];

function historyText(t: (key: string, fallback: string) => string, row: HistoryRow): string {
  if (row.action === 'object_access.updated') return t('objectDialogs.history.access', 'Changed the access');
  if (row.action === 'object_comment.created') return t('objectDialogs.history.commentAdded', 'Wrote a comment');
  if (row.action === 'object_comment.deleted') return t('objectDialogs.history.commentDeleted', 'Deleted a comment');
  const verb = row.action.split('.').at(-1) ?? '';
  return verbs.includes(verb) ? t(`objectDialogs.history.verb.${verb}`, row.summary) : row.summary;
}

/** «История изменений»: who did what with the object (people who may open the object). */
export function ObjectHistoryDialog({ type, id, title, onClose }: { type: ObjectType; id: string; title: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [rows, setRows] = useState<HistoryRow[] | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    listObjectHistory(type, id).then((response) => { if (live) setRows(response.items); }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [type, id]);

  return (
    <WindowFrame
      footer={<Button onClick={onClose} type="button">{t('objectDialogs.close', 'Close')}</Button>}
      onClose={onClose}
      open
      title={t('objectDialogs.history.title', 'Change history')}
      wide
    >
      {failed && <p className="lr-msg" role="alert">{t('objectDialogs.loadError', 'Unable to load.')}</p>}
      {rows === null && !failed && <p className="lr-msg" role="status">{t('objectDialogs.loading', 'Loading…')}</p>}
      {rows !== null && <p className="lr-msg">{title}</p>}
      {rows !== null && rows.length === 0 && <p className="lr-empty-s">{t('objectDialogs.history.empty', 'Nothing has been recorded for this object yet.')}</p>}
      {rows !== null && rows.length > 0 && <div className="obj-history">
        <table>
          <thead><tr><th scope="col">{t('objectDialogs.history.when', 'When')}</th><th scope="col">{t('objectDialogs.history.who', 'Who')}</th><th scope="col">{t('objectDialogs.history.what', 'What was done')}</th></tr></thead>
          <tbody>{rows.map((row) => <tr key={row.id}>
            <td>{new Date(row.at).toLocaleString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).replace(',', '')}</td><td>{row.actor ?? '—'}</td><td>{historyText((key, fallback) => t(key, fallback), row)}</td>
          </tr>)}</tbody>
        </table>
      </div>}
    </WindowFrame>
  );
}

/**
 * The three windows of stage 27.15 for any list: `menuItems(type, id, title)` gives the entries for a row menu,
 * `node` is put once on the page.
 */
export function useObjectDialogs() {
  const { t } = useTranslation();
  const session = useOptionalSession();
  const roles = session?.currentUser?.roles ?? [];
  const staff = roles.some((role) => role === 'admin' || role === 'manager' || role === 'instructor');
  const [target, setTarget] = useState<Target | null>(null);
  const close = useCallback(() => setTarget(null), []);
  const menuItems = (type: ObjectType, id: string, title: string): ReactNode => (<>
    <button onClick={() => setTarget({ kind: 'access', type, id, title })} role="menuitem" type="button">{t('objectDialogs.menu.access', 'Access…')}</button>
    <button onClick={() => setTarget({ kind: 'comments', type, id, title })} role="menuitem" type="button">{t('objectDialogs.menu.comments', 'Discussion')}</button>
    {staff && <button onClick={() => setTarget({ kind: 'history', type, id, title })} role="menuitem" type="button">{t('objectDialogs.menu.history', 'Change history')}</button>}
  </>);
  const node: ReactNode = !target ? null
    : target.kind === 'access' ? <ObjectAccessDialog id={target.id} onClose={close} title={target.title} type={target.type} />
      : target.kind === 'comments' ? <ObjectCommentsDialog id={target.id} onClose={close} title={target.title} type={target.type} />
        : <ObjectHistoryDialog id={target.id} onClose={close} title={target.title} type={target.type} />;
  return { menuItems, node, open: setTarget };
}
