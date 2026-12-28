import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { MAX_REACTION_EMOJIS, type LongreadReaction } from '@lms/shared/longread-visual';

import { text, type Props } from '../longread-visual/editorParts.js';
import { ReactionView } from './ReactionView.js';

const choices = ['👍', '❤️', '🔥', '🤔', '🎉', '👏', '💡', '✅', '❓', '😀', '😮', '😢'];

/** The question of a «reaction» block and the emoji offered under it: from two to six. */
export function ReactionEditor({ content, onChange }: Props) {
  const { t } = useTranslation();
  const id = useId();
  const value = content as unknown as LongreadReaction;
  const emojis = value.emojis ?? [];
  const toggle = (emoji: string) => onChange({ ...content, emojis: emojis.includes(emoji) ? emojis.filter((item) => item !== emoji) : [...emojis, emoji] });
  return <div>
    {text(t('longreadReaction.question'), `${id}-question`, value.question ?? '', 300, (question) => onChange({ ...content, question }))}
    <fieldset className="lv-reaction__row">
      <legend>{t('longreadReaction.emojis')}</legend>
      {[...new Set([...choices, ...emojis])].map((emoji) => <button key={emoji} type="button" aria-pressed={emojis.includes(emoji)}
        disabled={emojis.includes(emoji) ? emojis.length <= 2 : emojis.length >= MAX_REACTION_EMOJIS} onClick={() => toggle(emoji)}>{emoji}</button>)}
    </fieldset>
    <ReactionView content={{ question: value.question ?? '', emojis }} />
  </div>;
}
