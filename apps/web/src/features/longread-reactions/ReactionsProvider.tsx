import { useEffect, useMemo, useState, type ReactNode } from 'react';

import { listLongreadReactions, saveLongreadReaction, type BlockReactions } from '../../shared/api/longreadReactions.js';
import { ReactionsContext } from './context.js';

/** The counts of a longread as this reader sees them. In a preview a press is only shown, not kept. */
export function ReactionsProvider({ document, offline = false, children }: { document: { lessonId: string; preview?: boolean }; offline?: boolean; children: ReactNode }) {
  const lessonId = document.preview ? null : document.lessonId;
  const [state, setState] = useState<Record<string, BlockReactions>>({});
  useEffect(() => {
    if (!lessonId || offline) return;
    const controller = new AbortController();
    // Without the counts the buttons still work, so a failed read shows nothing.
    listLongreadReactions(lessonId, controller.signal).then((result) => { if (!controller.signal.aborted) setState(result ?? {}); }).catch(() => undefined);
    return () => controller.abort();
  }, [lessonId, offline]);

  const value = useMemo(() => ({
    offline,
    state,
    react: lessonId ? async (blockId: string, emoji: string | null) => {
      const result = await saveLongreadReaction(lessonId, blockId, emoji);
      setState((current) => ({ ...current, [blockId]: result }));
    } : null,
  }), [lessonId, offline, state]);
  return <ReactionsContext.Provider value={value}>{children}</ReactionsContext.Provider>;
}
