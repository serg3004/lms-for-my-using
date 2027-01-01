import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { getPublishedLongread, listMyLongreads, longreadTarget } from '../../shared/api/longreads.js';
import { useSession } from '../../shared/session.js';
import { downloadChapter } from './download.js';
import { offlineOwner, OfflineLimitError, ownerUser, readCopies, removeLessonCopies, type ChapterCopy } from '../../shared/offline/readingStore.js';

type Item = { lessonId: string; title: string; path: string | null };

/** Saving works where the offline reader can: a secure page with a service worker, caches and a database. */
const canSave = () => typeof navigator !== 'undefined' && 'serviceWorker' in navigator && typeof window !== 'undefined' && 'caches' in window && 'indexedDB' in window;

/** The longreads given to the person, and then everything else already saved on this device. */
function withSavedCopies(assigned: Item[] | null, copies: ChapterCopy[]) {
  const items: Item[] = [...(assigned ?? [])];
  for (const copy of copies) {
    const lessonId = copy.data.lessonId as string;
    if (!items.some((item) => item.lessonId === lessonId)) items.push({ lessonId, title: copy.title, path: null });
  }
  return items;
}

/** Every chapter the person may open is saved. */
async function saveLongread(item: Item & { path: string }, userId: string, locale: string) {
  const signal = new AbortController().signal;
  const first = await getPublishedLongread(item.lessonId);
  for (const chapter of first.navigation.allowedAnchors) {
    const page = chapter === first.navigation.chapter ? first : await getPublishedLongread(item.lessonId, chapter);
    const original = (page.lessonId as string | null) ? page : { ...page, lessonId: item.lessonId };
    await downloadChapter({ original, title: item.title, userId, locale, path: item.path, signal });
  }
}

function OfflineRow({ item, saved, busy, onToggle }: { item: Item; saved: boolean; busy: string | null; onToggle: () => void }) {
  const { t } = useTranslation();
  return (
    <li>
      <label>
        <input checked={saved} className="admin-switch" disabled={!canSave() || busy !== null} onChange={onToggle} role="switch" type="checkbox" />
        <span><b>{item.title}</b><small>{t(busy === item.lessonId ? 'longreadOffline.downloading' : saved ? 'admin.whatsNew.offlineSaved' : 'admin.whatsNew.offlineSave')}</small></span>
      </label>
    </li>
  );
}

/**
 * Stage 28.10: «Read without the internet»: the longreads given to the person can be saved to this device as a whole,
 * and everything already saved (single chapters of course lessons too) can be removed here.
 */
export function OfflineReadingCard() {
  const { t, i18n } = useTranslation();
  const { currentUser } = useSession();
  const userId = currentUser?.id;
  const [assigned, setAssigned] = useState<Item[] | null>(null);
  const [copies, setCopies] = useState<ChapterCopy[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<'limit' | 'downloadFailed' | null>(null);

  const refresh = useCallback(async () => {
    const owner = offlineOwner();
    if (!owner || ownerUser(owner) !== userId) { setCopies([]); return; }
    setCopies(await readCopies(owner).catch(() => []));
  }, [userId]);

  useEffect(() => {
    void refresh();
    listMyLongreads()
      .then((rows) => setAssigned((rows ?? []).map((row) => ({ lessonId: longreadTarget(row.longreadId), title: row.title, path: `/learn/longreads/${encodeURIComponent(row.longreadId)}` }))))
      .catch(() => setAssigned([]));
  }, [refresh]);

  const saved = new Set(copies.map((copy) => copy.data.lessonId as string));
  const items = withSavedCopies(assigned, copies);

  async function toggle(item: Item) {
    if (busy || !userId) return;
    setBusy(item.lessonId);
    setError(null);
    try {
      if (saved.has(item.lessonId)) {
        await removeLessonCopies(offlineOwner()!, item.lessonId);
      } else if (item.path) {
        await saveLongread({ ...item, path: item.path }, userId, i18n.language);
      }
    } catch (cause) {
      setError(cause instanceof OfflineLimitError ? 'limit' : 'downloadFailed');
    } finally {
      await refresh();
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="wn-offline" className="admin-card">
      <h2 className="wn-head" id="wn-offline">{t('admin.whatsNew.offlineTitle', 'Read without the internet')}</h2>
      {assigned !== null && items.length === 0 ? <p className="wn-hint">{t('admin.whatsNew.offlineEmpty', 'No longreads are assigned to you yet. A chapter of a course can be saved from the chapter itself.')}</p> : null}
      {!canSave() && items.length > 0 ? <p className="wn-hint">{t('admin.whatsNew.offlineUnavailable', 'This browser cannot save pages for reading without the internet.')}</p> : null}
      <ul className="wn-offline">
        {items.map((item) => <OfflineRow busy={busy} item={item} key={item.lessonId} onToggle={() => void toggle(item)} saved={saved.has(item.lessonId)} />)}
      </ul>
      {error ? <p className="rp-note rp-note--error" role="alert">{t(`longreadOffline.${error}`)}</p> : null}
    </section>
  );
}
