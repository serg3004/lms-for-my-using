import { useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { askAi } from '../../shared/api/ai.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';

type Turn = { role: 'user' | 'assistant'; text: string; error?: boolean };

/** Stage 27.20: one conversation with the helper. Nothing is saved: closing the window or pressing «Clear» forgets it. */
export function useChat() {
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

  return { turns, text, setText, busy, logRef, send, clear: () => setTurns([]) };
}

export type Chat = ReturnType<typeof useChat>;

/** The hint, the quick questions and the conversation. */
export function ChatLog({ chat, name, suggestions, intro, note }: { chat: Chat; name: string; suggestions: readonly string[]; intro?: string; note?: string }) {
  const { t } = useTranslation();
  const { turns, busy, logRef, send } = chat;
  return (
    <div className="hp-chat">
      {note ? <p className="rp-muted">{note}</p> : null}
      {turns.length === 0 && intro ? <p className="hp-hint"><LineIcon name="bot" size={16} /><span>{intro}</span></p> : null}
      {turns.length > 0 || busy ? (
        <div aria-label={t('askHelper.log')} aria-live="polite" className="hp-chat__log" ref={logRef} role="log" tabIndex={0}>
          {turns.map((turn, index) => (
            <p className={`hp-msg hp-msg--${turn.role}${turn.error ? ' hp-msg--error' : ''}`} key={index}>
              <strong>{turn.role === 'user' ? t('askHelper.you') : name}</strong>
              {turn.text}
            </p>
          ))}
          {busy ? <p className="rp-muted" role="status">{t('askHelper.thinking')}</p> : null}
        </div>
      ) : null}
      <div className="hp-chips">
        {suggestions.map((suggestion) => (
          <button className="hp-chip" disabled={busy} key={suggestion} onClick={() => void send(suggestion)} type="button">{suggestion}</button>
        ))}
      </div>
    </div>
  );
}

/** Own question: a field, «Send» and, in a window, «Clear» with the first answer. */
export function ChatForm({ chat, autoFocus, clearable }: { chat: Chat; autoFocus?: boolean; clearable?: boolean }) {
  const { t } = useTranslation();
  const { turns, text, setText, busy, send, clear } = chat;
  return (
    <form className="hp-chat__form" onSubmit={(event: FormEvent) => { event.preventDefault(); void send(text); }}>
      <input aria-label={t('askHelper.placeholder')} autoFocus={autoFocus} maxLength={2000} onChange={(event) => setText(event.target.value)} placeholder={t('askHelper.placeholder')} value={text} />
      <Button aria-label={t('askHelper.send')} className="hp-send" disabled={busy || !text.trim()} type="submit"><span>{t('askHelper.send')}</span><LineIcon name="send" size={18} /></Button>
      {clearable && turns.length > 0 ? <Button onClick={clear} type="button" variant="secondary">{t('askHelper.clear')}</Button> : null}
    </form>
  );
}

/** The whole conversation in one place (the settings page of AI). */
export function ChatPanel({ name, suggestions, intro, head }: { name: string; suggestions: readonly string[]; intro: string; head: (chat: Chat) => ReactNode }) {
  const chat = useChat();
  return (
    <>
      {head(chat)}
      <div className="hp-chat hp-chat--panel">
        {chat.turns.length === 0 ? <p className="ai-greeting">{intro}</p> : null}
        <ChatLog chat={chat} name={name} suggestions={suggestions} />
        <ChatForm chat={chat} />
      </div>
    </>
  );
}
