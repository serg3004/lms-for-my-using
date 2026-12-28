import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { ChatForm, ChatLog, useChat } from './ChatPanel.js';

/** The conversation lives in its own component, so that closing the window forgets it. */
function Conversation({ name, onClose, open }: { name: string; onClose: () => void; open: boolean }) {
  const { t } = useTranslation();
  const chat = useChat();
  // The reference shows only the quick questions; an own question opens a field in the bottom row (and stays once the conversation began).
  const [asking, setAsking] = useState(false);
  return (
    <WindowFrame
      className="hp-window"
      footer={(
        <>
          {asking || chat.turns.length > 0 ? <ChatForm autoFocus={asking && chat.turns.length === 0} chat={chat} clearable /> : <Button className="hp-own" onClick={() => setAsking(true)} variant="ghost">{t('askHelper.own')}</Button>}
          <Button onClick={onClose} variant="secondary">{t('askHelper.close')}</Button>
        </>
      )}
      onClose={onClose}
      open={open}
      title={t('askHelper.title')}
    >
      <ChatLog chat={chat} intro={t('askHelper.intro')} name={name || t('askHelper.title')} suggestions={[0, 1, 2, 3].map((index) => t(`askHelper.suggestion.${index}`))} />
    </WindowFrame>
  );
}

/** Stage 27.20: the window «Помощник» opened by the robot button of the top bar. */
export function AskHelperDialog({ open, onClose, name }: { open: boolean; onClose: () => void; name: string }) {
  return <Conversation name={name} onClose={onClose} open={open} />;
}
