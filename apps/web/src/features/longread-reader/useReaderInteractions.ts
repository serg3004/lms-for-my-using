import { useEffect, useRef, type RefObject } from 'react';

import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import type { InteractionSession } from './interactionLedger.js';
import { startTracking } from './interactionTracking.js';

export function useReaderInteractions(article: RefObject<HTMLElement | null>, data: LongreadReaderDocument) {
  const session = useRef<InteractionSession | null>(null);
  const finalize = useRef<(() => void) | null>(null);
  const { lessonId, version, feedbackEnabled } = data;
  const chapter = data.navigation.chapter, language = data.language?.requested;
  useEffect(() => {
    const node = article.current;
    if (!node || !feedbackEnabled || version === null || !globalThis.crypto?.randomUUID) return;
    const key = `${lessonId}:${version}`;
    const current = session.current?.key === key ? session.current : { key, token: crypto.randomUUID(), sequence: 0, send: Promise.resolve() };
    session.current = current;
    const tracking = startTracking(node, { lessonId, version, chapter, language, session: current });
    finalize.current = tracking.finish;
    return () => {
      tracking.stop();
      if (finalize.current === tracking.finish) finalize.current = null;
    };
  }, [article, chapter, feedbackEnabled, language, lessonId, version]);
  useEffect(() => {
    if (data.completion?.completed) finalize.current?.();
  }, [data.completion?.completed]);
}
