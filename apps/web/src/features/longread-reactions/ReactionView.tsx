import { useContext, useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadReaction } from '@lms/shared/longread-visual';

import { ReactionsContext } from './context.js';
import './reactions.css';

/** A question in the text with emoji to press; the reader's own one is marked and everyone's counts stand beside. */
export function ReactionView({ content, blockId }: { content: LongreadReaction; blockId?: string }) {
  const { t } = useTranslation();
  const questionId = useId();
  const { offline, state, react } = useContext(ReactionsContext);
  const [local, setLocal] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const saved = blockId && react ? state[blockId] : undefined;
  const mine = react ? saved?.mine ?? null : local;

  async function press(emoji: string) {
    const next = emoji === mine ? null : emoji;
    if (!react || !blockId) { setLocal(next); return; }
    setBusy(true);
    setFailed(false);
    try { await react(blockId, next); } catch { setFailed(true); } finally { setBusy(false); }
  }

  return <div className="lv-reaction" role="group" aria-labelledby={questionId}>
    <p id={questionId}><strong>{content.question}</strong></p>
    <div className="lv-reaction__row">
      {content.emojis.map((emoji) => <button key={emoji} type="button" aria-pressed={mine === emoji} disabled={busy || offline} onClick={() => void press(emoji)}>
        <span>{emoji}</span>{Boolean(saved?.counts[emoji]) && <b>{saved!.counts[emoji]}</b>}
      </button>)}
    </div>
    {offline && <p role="note">{t('longreadReaction.offline')}</p>}
    {failed && <p role="alert">{t('longreadReaction.failed')}</p>}
  </div>;
}
