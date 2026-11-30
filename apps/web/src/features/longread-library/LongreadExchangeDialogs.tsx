import { useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { downloadLongreadExchange, importLongreadFile, issueLongreadExchangeCode, redeemLongreadExchangeCode } from '../../shared/api/longreads.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { Button, Dialog } from '../../shared/ui.js';

const exchangeErrors = new Set(['invalidFile', 'foreignFile', 'fileUnavailable', 'invalidContent', 'invalidCode', 'tooLarge']);
const codeStyle = { fontFamily: 'var(--font-mono, monospace)', fontSize: '0.8125rem' };
function exchangeErrorKey(error: unknown) {
  if (error instanceof ApiClientError) {
    const reason = error.details[0]?.code;
    if (reason && exchangeErrors.has(reason)) return `longreadExchange.${reason}`;
    if (error.status === 413) return 'longreadExchange.tooLarge';
    if (error.status === 401 || error.status === 403 || error.status === 404) return 'longreadExchange.forbidden';
    if (error.status === 400) return 'longreadExchange.invalidFile';
  }
  return 'longreadExchange.failed';
}

export function ShareLongreadDialog({ longreadId, onClose }: { longreadId: string; onClose: () => void }) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [issued, setIssued] = useState<{ code: string; expiresAt: string }>();
  const [copied, setCopied] = useState(false);
  const codeInput = useRef<HTMLInputElement>(null);

  async function prepare(action: 'file' | 'code') {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      if (action === 'code') {
        setIssued(await issueLongreadExchangeCode(longreadId));
        setCopied(false);
      } else {
        const { blob, filename } = await downloadLongreadExchange(longreadId);
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = filename ?? 'draft.longread';
        document.body.appendChild(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      }
    } catch (cause) {
      setError(exchangeErrorKey(cause));
    } finally {
      setBusy(false);
    }
  }

  async function copyCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
    } catch {
      codeInput.current?.focus();
      codeInput.current?.select();
    }
  }

  return <Dialog open onClose={() => { if (!busy) onClose(); }} labelledBy={`${id}-title`} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id={`${id}-title`}>{t('longreadExchange.share')}</h2>
      <button className="admin-dialog__close" disabled={busy} type="button" aria-label={t('longread.close')} onClick={onClose}>✕</button>
    </div>
    <div className="admin-form">
      <div className="admin-form__actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={() => void prepare('file')}>{t('longreadExchange.download')}</Button>
        <Button type="button" disabled={busy} onClick={() => void prepare('code')}>{t(issued ? 'longreadExchange.replaceCode' : 'longreadExchange.issueCode')}</Button>
      </div>
      {issued && <>
        <label htmlFor={`${id}-code`}>{t('longreadExchange.code')}</label>
        <input id={`${id}-code`} ref={codeInput} value={issued.code} readOnly dir="ltr" style={codeStyle} />
        <p className="admin-form__hint">{t('longreadExchange.expires', { date: new Date(issued.expiresAt).toLocaleString(i18n.resolvedLanguage ?? i18n.language) })}</p>
        <div className="admin-form__actions">
          <Button type="button" variant="secondary" onClick={() => void copyCode(issued.code)}>{t('longreadExchange.copyCode')}</Button>
          {copied && <span role="status">{t('longreadExchange.copied')}</span>}
        </div>
      </>}
      {busy && <p role="status">{t('longreadExchange.working')}</p>}
      {error && <p role="alert" className="admin-form__error">{t(error)}</p>}
    </div>
  </Dialog>;
}

export function ImportLongreadDialog({ onClose, onImported }: { onClose: () => void; onImported: (longread: { id: string; title: string }) => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [method, setMethod] = useState<'file' | 'code'>('file');
  const [file, setFile] = useState<File | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || (method === 'file' && !file) || (method === 'code' && !code.trim())) return;
    setBusy(true);
    setError('');
    try {
      const created = method === 'file' ? await importLongreadFile(file!) : await redeemLongreadExchangeCode(code.trim());
      onImported(created);
    } catch (cause) {
      setError(exchangeErrorKey(cause));
      setBusy(false);
    }
  }

  return <Dialog open onClose={() => { if (!busy) onClose(); }} labelledBy={`${id}-title`} className="admin-dialog">
    <div className="admin-dialog__header">
      <h2 id={`${id}-title`}>{t('longreadExchange.import')}</h2>
      <button className="admin-dialog__close" disabled={busy} type="button" aria-label={t('longread.close')} onClick={onClose}>✕</button>
    </div>
    <form className="admin-form" onSubmit={(event) => void submit(event)}>
      <label htmlFor={`${id}-method`}>{t('longreadExchange.method')}</label>
      <select id={`${id}-method`} value={method} disabled={busy} onChange={(event) => {
        setMethod(event.target.value === 'code' ? 'code' : 'file');
        setFile(null);
        setError('');
      }}>
        <option value="file">{t('longreadExchange.fromFile')}</option>
        <option value="code">{t('longreadExchange.fromCode')}</option>
      </select>
      {method === 'file' ? <>
        <label htmlFor={`${id}-file`}>{t('longreadExchange.file')}</label>
        <input id={`${id}-file`} type="file" accept=".longread,application/octet-stream" disabled={busy}
          onChange={(event) => { setFile(event.target.files?.[0] ?? null); setError(''); }} />
      </> : <>
        <label htmlFor={`${id}-code`}>{t('longreadExchange.code')}</label>
        <input id={`${id}-code`} value={code} maxLength={128} disabled={busy} autoComplete="off" autoCapitalize="none" spellCheck={false} dir="ltr" style={codeStyle}
          onChange={(event) => { setCode(event.target.value); setError(''); }} />
      </>}
      <p className="admin-form__hint">{t('longreadExchange.importHint')}</p>
      {busy && <p role="status">{t('longreadExchange.working')}</p>}
      {error && <p role="alert" className="admin-form__error">{t(error)}</p>}
      <div className="admin-form__actions">
        <Button type="button" variant="secondary" disabled={busy} onClick={onClose}>{t('longread.cancel')}</Button>
        <Button type="submit" disabled={busy || (method === 'file' ? !file : !code.trim())}>{t('longreadExchange.import')}</Button>
      </div>
    </form>
  </Dialog>;
}
