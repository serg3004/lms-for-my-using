import { useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { askAi } from '../../shared/api/ai.js';
import { ApiClientError } from '../../shared/apiClient.js';

type Turn = { role: 'user' | 'assistant'; text: string; error?: boolean };

/** Stage 27.20: one conversation with the helper. Nothing is saved: closing the window or pressing «Clear» forgets it. */
export function ChatPanel({ name, suggestions, intro, note }: { name: string; suggestions: readonly string[]; intro?: string; note?: string }) {
  const { t, i18n } = useTranslation();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const logRef = useRef<HTMLDivElement>(null);

  const reason = (error: unknown) => {
    const status = error instanceof ApiClientError ? error.status : 0;
    return status === 503 ? t('askHelper.notConnected') : status === 403 ? t('askHelper.off') : status === 429 ? t('askHelper.limit') : t('askHelper.error');
  };

  async function send(question: string) {
    const asked = question.trim();
    if (!asked || busy) return;
    const history = turns.filter((turn) => !turn.error).slice(-6).map(({ role, text: said }) => ({ role, text: said }));
    setTurns((list) => [...list, { role: 'user', text: asked }]);
    setText('');
    setBusy(true);
    try {
      const language = (['ru', 'en', 'kk', 'zh'] as const).find((code) => code === i18n.language);
      const answer = await askAi({ text: asked, ...(history.length ? { history } : {}), ...(language ? { language } : {}) });
      setTurns((list) => [...list, { role: 'assistant', text: answer.text }]);
    } catch (error) {
      setTurns((list) => [...list, { role: 'assistant', text: reason(error), error: true }]);
    } finally {
      setBusy(false);
      requestAnimationFrame(() => logRef.current?.scrollTo?.({ top: logRef.current.scrollHeight }));
    }
  }

  return (
    <div className="hp-chat">
      {note ? <p className="rp-muted">{note}</p> : null}
      <div aria-label={t('askHelper.log')} aria-live="polite" className="hp-chat__log" ref={logRef} role="log" tabIndex={0}>
        {turns.length === 0 && intro ? <p className="rp-muted">{intro}</p> : null}
        {turns.map((turn, index) => (
          <p className={`hp-msg hp-msg--${turn.role}${turn.error ? ' hp-msg--error' : ''}`} key={index}>
            <strong>{turn.role === 'user' ? t('askHelper.you') : name}</strong>
            {turn.text}
          </p>
        ))}
        {busy ? <p className="rp-muted" role="status">{t('askHelper.thinking')}</p> : null}
      </div>
      <div className="hp-chips">
        {suggestions.map((suggestion) => (
          <button className="hp-chip" disabled={busy} key={suggestion} onClick={() => void send(suggestion)} type="button">{suggestion}</button>
        ))}
      </div>
      <form className="hp-chat__form" onSubmit={(event: FormEvent) => { event.preventDefault(); void send(text); }}>
        <input aria-label={t('askHelper.placeholder')} maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder={t('askHelper.placeholder')} value={text} />
        <button className="admin-btn admin-btn--primary" disabled={busy || !text.trim()} type="submit">{t('askHelper.send')}</button>
        <button className="admin-btn admin-btn--secondary" disabled={turns.length === 0} onClick={() => setTurns([])} type="button">{t('askHelper.clear')}</button>
      </form>
    </div>
  );
}
