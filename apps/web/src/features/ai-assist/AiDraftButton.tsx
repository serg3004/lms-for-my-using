import type { AiFeature } from '@lms/shared/ai';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { requestAiDraft } from '../../shared/api/ai.js';
import { useAiFeature } from './useAiFeature.js';

type Props = { feature: AiFeature; text: string; language?: 'ru' | 'en' | 'kk' | 'zh'; label?: string; onDraft: (text: string) => void };

/**
 * PR 560: the one entry point editors use for an AI function. It renders nothing unless the organization allows the function,
 * sends only the text it is given, and hands the answer back as a draft for the author to check (nothing is saved here).
 * Nothing mounts it yet: PR 586 (picture description) and PR 596 (translation) connect it.
 */
export function AiDraftButton({ feature, text, language, label, onDraft }: Props) {
  const { t } = useTranslation();
  const allowed = useAiFeature(feature);
  const [state, setState] = useState<'idle' | 'working' | 'error' | 'done'>('idle');
  if (!allowed) return null;

  async function ask() {
    setState('working');
    try {
      const draft = await requestAiDraft({ feature, text, ...(language ? { language } : {}) });
      onDraft(draft.text);
      setState('done');
    } catch {
      setState('error');
    }
  }

  return (
    <span className="ai-draft">
      <button type="button" className="admin-btn" disabled={state === 'working' || !text.trim()} onClick={() => void ask()}>
        {state === 'working' ? t('ai.draftWorking') : (label ?? t('ai.draftButton'))}
      </button>
      {state === 'done' ? <small role="status">{t('ai.draftNote')}</small> : null}
      {state === 'error' ? <small role="alert">{t('ai.draftError')}</small> : null}
    </span>
  );
}
