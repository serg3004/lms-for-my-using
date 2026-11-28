import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { apiRequest } from '../../shared/apiClient.js';

type Editors = Array<{ userId: string; name: string; lastSeenAt: string }>;
/** How often the open editor tells the server it is still open; the server forgets a silent editor after 90 seconds. */
export const PRESENCE_INTERVAL_MS = 30_000;

/**
 * PR 542: tells the server that this author has the test open and warns when somebody else has it open too.
 * The warning never blocks the form: the version check on saving is what keeps one author from overwriting another.
 */
export function EditorPresence({ assessmentId }: { assessmentId: string }) {
  const { t, i18n } = useTranslation();
  const [editors, setEditors] = useState<Editors>([]);

  useEffect(() => {
    let active = true;
    const path = `/assessments/${assessmentId}/editor/presence`;
    const beat = () => {
      if (document.visibilityState === 'hidden') return;
      void apiRequest<{ editors: Editors }>(path, { method: 'POST' }).then(
        (result) => { if (active) setEditors(Array.isArray(result?.editors) ? result.editors : []); },
        () => undefined,
      );
    };
    beat();
    const timer = window.setInterval(beat, PRESENCE_INTERVAL_MS);
    document.addEventListener('visibilitychange', beat);
    return () => {
      active = false;
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', beat);
      void apiRequest(path, { method: 'DELETE' }).catch(() => undefined);
    };
  }, [assessmentId]);

  if (!editors.length) return null;
  const time = new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit' });
  return <p role="status" className="admin-form__hint" data-testid="editor-presence">
    {t('admin.assessmentBuilder.coEditing.now', { names: editors.map((editor) => `${editor.name} (${time.format(new Date(editor.lastSeenAt))})`).join(', '), count: editors.length })}
  </p>;
}
