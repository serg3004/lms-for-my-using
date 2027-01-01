import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import { chapterCopyKey, downloadChapter } from './download.js';
import { offlineOwner, offlineOwnerKey, offlineReaderPath, OfflineLimitError, ownerUser, readCopies, type ChapterCopy } from '../../shared/offline/readingStore.js';

import { formatMiB, offlineButton } from './display.js';

export function DownloadChapter({ data, title, userId, locked }: {
  data: LongreadReaderDocument; title: string; userId: string; locked: boolean;
}) {
  const { t, i18n } = useTranslation();
  const [copies, setCopies] = useState<ChapterCopy[]>([]);
  const [online, setOnline] = useState(navigator.onLine);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const active = useRef<AbortController>(null);
  const key = chapterCopyKey(data.lessonId, data.navigation.chapter, data.language?.requested);
  const path = window.location.pathname;
  useEffect(() => {
    let mounted = true;
    const refresh = () => {
      const owner = offlineOwner();
      if (!owner || ownerUser(owner) !== userId) { setCopies([]); return; }
      void readCopies(owner).then((rows) => { if (mounted && offlineOwner() === owner) setCopies(rows); }).catch(() => undefined);
    };
    const connection = () => { setOnline(navigator.onLine); if (!navigator.onLine) active.current?.abort(); };
    const storage = (event: StorageEvent) => { if (event.key === offlineOwnerKey || event.key === null) refresh(); };
    refresh();
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('storage', storage);
    window.addEventListener('offline-reading-cleared', refresh);
    window.addEventListener('pageshow', refresh);
    return () => {
      mounted = false;
      active.current?.abort();
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('storage', storage);
      window.removeEventListener('offline-reading-cleared', refresh);
      window.removeEventListener('pageshow', refresh);
    };
  }, [userId]);
  const copy = copies.find((row) => row.key === key && row.data.version === data.version);
  const library = copy ? `${offlineReaderPath}?path=${encodeURIComponent(path)}&chapter=${encodeURIComponent(data.navigation.chapter)}&copy=${encodeURIComponent(copy.key)}` : offlineReaderPath;

  async function download() {
    const controller = new AbortController();
    active.current = controller;
    setBusy(true); setError('');
    void navigator.storage?.persist?.().catch(() => undefined);
    try {
      const saved = await downloadChapter({ original: data, title, userId, locale: i18n.language, path, signal: controller.signal });
      if (!controller.signal.aborted) setCopies((rows) => [...rows.filter((row) => row.key !== saved.key), saved]);
    } catch (cause) {
      if (!controller.signal.aborted) setError(cause instanceof OfflineLimitError ? 'limit' : 'downloadFailed');
    } finally {
      if (active.current === controller) { active.current = null; setBusy(false); }
    }
  }

  return <div className="lr-no-print" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginBlock: 12 }}>
    <button type="button" className="admin-btn admin-btn--secondary" style={offlineButton} disabled={busy || locked || !online || !!copy && copy.missing === 0} onClick={() => void download()}>
      {t(busy ? 'longreadOffline.downloading' : 'longreadOffline.download')}
    </button>
    {(copies.length > 0 || !online) && <a href={library} className="admin-btn admin-btn--secondary" style={offlineButton}>{t('longreadOffline.library')}</a>}
    {!online && <span role="status">{t('longreadOffline.noNetwork')}</span>}
    {copy && <span role="status">{t('longreadOffline.downloaded', { size: formatMiB(copy.bytes, i18n.language) })}</span>}
    {copy && copy.missing > 0 && <span role="status">{t('longreadOffline.partial')}</span>}
    {error && <span role="alert">{t(`longreadOffline.${error}`)}</span>}
  </div>;
}
