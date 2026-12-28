import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listNotificationTexts, saveNotificationText, TEXT_LANGS, type NotificationText, type TextLang } from '../../shared/api/notificationTexts.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

const LANG_NAMES: Record<TextLang, string> = { ru: 'Русский', en: 'English', kk: 'Қазақша', zh: '中文' };

/** Stage 28.10: the administrator's own wording of letters and notices, one text and one language at a time. */
export function NotificationTextsWindow({ onClose }: { onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const [items, setItems] = useState<NotificationText[] | null>(null);
  const [key, setKey] = useState('');
  const [lang, setLang] = useState<TextLang>(() => TEXT_LANGS.find((code) => i18n.resolvedLanguage?.startsWith(code)) ?? 'ru');
  const [draft, setDraft] = useState({ title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'saved' } | { kind: 'error'; message: string } | null>(null);

  useEffect(() => {
    let alive = true;
    listNotificationTexts()
      .then((result) => { if (alive) { setItems(result.items); setKey(result.items[0]?.key ?? ''); } })
      .catch(() => { if (alive) setStatus({ kind: 'error', message: t('noticeTexts.loadError') }); });
    return () => { alive = false; };
  }, [t]);

  const current = items?.find((item) => item.key === key);
  const standard = current?.standard[lang];
  const custom = current?.custom[lang];
  useEffect(() => { setDraft({ title: custom?.title ?? '', body: custom?.body ?? '' }); }, [key, lang, custom?.title, custom?.body]);

  const nameOf = (item: NotificationText) => {
    const name = item.kind === 'letter' ? t(`noticeTexts.letters.${item.key}`) : t(`notifications.types.${item.key}.title`);
    return item.custom && Object.keys(item.custom).length > 0 ? `${name} ✓` : name;
  };

  async function save(value: { title: string; body: string }) {
    if (!current) return;
    setBusy(true);
    setStatus(null);
    try {
      const saved = await saveNotificationText({ key: current.key, lang, ...value });
      setItems((list) => list?.map((item) => (item.key === saved.key ? { ...item, custom: saved.custom } : item)) ?? list);
      setDraft(value);
      setStatus({ kind: 'saved' });
    } catch (error) {
      setStatus({ kind: 'error', message: error instanceof ApiClientError && error.status === 400 ? t('noticeTexts.refused', { names: current.required.concat(current.placeholders).filter((name, index, all) => all.indexOf(name) === index).map((name) => `{{${name}}}`).join(' ') }) : t('noticeTexts.saveError') });
    } finally {
      setBusy(false);
    }
  }

  const names = (list: string[]) => list.map((name) => `{{${name}}}`).join('  ');
  return (
    <WindowFrame
      onClose={onClose}
      open
      title={t('noticeTexts.window')}
      wide
      footer={<>
        <Button type="button" variant="text" disabled={busy || !custom} onClick={() => void save({ title: '', body: '' })}>{t('noticeTexts.reset')}</Button>
        <Button type="button" variant="secondary" onClick={onClose}>{t('common.close')}</Button>
        <Button type="button" disabled={busy || !current} onClick={() => void save({ title: draft.title.trim(), body: draft.body.trim() })}>{t('common.save')}</Button>
      </>}
    >
      {!items ? <p role="status">{status?.kind === 'error' ? status.message : t('learn.loading')}</p> : (
        <div className="lr-fgrid">
          <div className="lr-field">
            <label htmlFor="nt-key">{t('noticeTexts.text')}</label>
            <select className="lr-input" id="nt-key" onChange={(event) => { setKey(event.target.value); setStatus(null); }} value={key}>
              {(['letter', 'notice'] as const).map((kind) => (
                <optgroup key={kind} label={t(`noticeTexts.kind.${kind}`)}>
                  {items.filter((item) => item.kind === kind).map((item) => <option key={item.key} value={item.key}>{nameOf(item)}</option>)}
                </optgroup>
              ))}
            </select>
          </div>
          <div className="lr-field">
            <label htmlFor="nt-lang">{t('noticeTexts.language')}</label>
            <select className="lr-input" id="nt-lang" onChange={(event) => { setLang(event.target.value as TextLang); setStatus(null); }} value={lang}>
              {TEXT_LANGS.map((code) => <option key={code} value={code}>{LANG_NAMES[code]}</option>)}
            </select>
          </div>
          <div className="lr-field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="nt-title">{t(current?.kind === 'letter' ? 'noticeTexts.subject' : 'noticeTexts.heading')}</label>
            <input className="lr-input" id="nt-title" maxLength={200} onChange={(event) => setDraft((value) => ({ ...value, title: event.target.value }))} placeholder={standard?.title} value={draft.title} />
          </div>
          <div className="lr-field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="nt-body">{t('noticeTexts.body')}</label>
            <textarea className="lr-input" id="nt-body" maxLength={4000} onChange={(event) => setDraft((value) => ({ ...value, body: event.target.value }))} placeholder={standard?.body} rows={8} style={{ resize: 'vertical', minHeight: 140 }} value={draft.body} />
            <small>{t('noticeTexts.hint')}</small>
            {current && current.placeholders.length > 0 ? <small style={{ overflowWrap: 'anywhere' }}>{t('noticeTexts.placeholders')} {names(current.placeholders)}</small> : null}
            {current && current.required.length > 0 ? <small>{t('noticeTexts.required')} {names(current.required)}</small> : null}
            {!draft.body && standard?.body ? <Button size="sm" type="button" variant="text" onClick={() => setDraft({ title: draft.title || (standard.title ?? ''), body: standard.body ?? '' })}>{t('noticeTexts.startFromStandard')}</Button> : null}
          </div>
        </div>
      )}
      {items && status ? <p className={status.kind === 'error' ? 'admin-form__error' : undefined} role={status.kind === 'error' ? 'alert' : 'status'}>{status.kind === 'error' ? status.message : t('noticeTexts.saved')}</p> : null}
    </WindowFrame>
  );
}
