import { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { useTranslation } from 'react-i18next';

import './i18n/index.js';
import { ApiClientError } from './shared/apiClient.js';
import { getCurrentUser } from './shared/api/auth.js';
import { applyThemeSettings, getStoredThemeSettings } from './shared/theme.js';
import { initThemeMode } from './shared/themeMode.js';
import { readHash } from './features/longread-reader/model.js';
import { LongreadReader } from './features/longread-reader/LongreadReader.js';
import type { OfflineMedia } from './features/longread-files/Media.js';
import { formatMiB, offlineButton } from './features/longread-offline/display.js';
import {
  clearOfflineReading, offlineOwner, offlineOwnerKey, offlineReaderPath, ownerUser, queueChange, readChanges, readCopies, removeCopies, withCompletedChapter,
  type ChapterCopy, type OfflineChange,
} from './features/longread-offline/store.js';
import { syncOfflineProgress } from './features/longread-offline/sync.js';
import './features/longread-reader/print.css';
import './styles/index.css';

const buttonClass = 'admin-btn admin-btn--secondary';
const requested = new URLSearchParams(window.location.search);

function SavedChapter({ copy, sync, onQueued }: { copy: ChapterCopy; sync: () => Promise<void>; onQueued: () => void }) {
  const { t } = useTranslation();
  const [data, setData] = useState(copy.data);
  const [media, setMedia] = useState<OfflineMedia | null>(null);
  const [error, setError] = useState(false);
  const syncTimer = useRef<ReturnType<typeof setTimeout>>(null);
  useEffect(() => () => { if (syncTimer.current) clearTimeout(syncTimer.current); }, []);
  useEffect(() => {
    const urls = Object.fromEntries(Object.entries(copy.media).map(([id, file]) => [id, {
      url: URL.createObjectURL(file.blob), animated: file.animated,
    }]));
    setMedia(urls);
    return () => Object.values(urls).forEach(({ url }) => URL.revokeObjectURL(url));
  }, [copy.media]);
  useEffect(() => {
    // Refresh completion after successful sync while keeping the active viewport.
    setData((current) => ({ ...current, completion: copy.data.completion }));
  }, [copy.data.completion]);
  const chapter = copy.data.navigation.chapter;
  const user = ownerUser(copy.owner);
  const save = useCallback(async (index: number | null, scrollFraction?: number, complete?: true) => {
    const { lessonId, version, language } = copy.data;
    if (version === null || offlineOwner() !== copy.owner) throw new Error('Offline chapter unavailable');
    const change: OfflineChange = {
      key: complete ? JSON.stringify(['complete', lessonId, version, chapter]) : JSON.stringify(['position', lessonId]),
      owner: copy.owner, lessonId, version, chapter, headingIndex: index, scrollFraction,
      language: language?.requested, occurredAt: Date.now(), complete, copyKey: copy.key,
    };
    await queueChange(change);
    onQueued();
    if (complete) setData((current) => withCompletedChapter(current, new Date(change.occurredAt).toISOString()));
    else if (scrollFraction === undefined) setData((current) => ({ ...current, navigation: { ...current.navigation, headingIndex: index, scrollFraction } }));
    setError(false);
    if (navigator.onLine) {
      if (syncTimer.current) clearTimeout(syncTimer.current);
      syncTimer.current = setTimeout(() => { void sync(); }, 2000);
    }
  }, [copy.data, copy.key, copy.owner, chapter, sync, onQueued]);
  const rememberScroll = useCallback((fraction: number) => {
    void save(null, fraction).catch(() => setError(true));
  }, [save]);
  return <div className={data.settings.allowPrint ? 'lr-print-page' : 'lr-print-page lr-print-off'}>
    <h1>{copy.title}</h1>
    {copy.missing > 0 && <p role="status">{t('longreadOffline.partial')}</p>}
    {error && <p role="alert">{t('longreadOffline.localFailed')}</p>}
    {media && <LongreadReader data={data} readerId={user} offlineMedia={media} onScrollPosition={rememberScroll}
      onNavigate={async (anchor, index) => {
        if (anchor === chapter && index !== undefined) await save(index).catch(() => setError(true));
      }}
      onCompleteOffline={() => save(null, undefined, true)} />}
  </div>;
}

function OfflineReader() {
  const { t, i18n } = useTranslation();
  const [copies, setCopies] = useState<ChapterCopy[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const onQueued = useCallback(() => setPending(true), []);

  const refresh = useCallback(async (initial = false) => {
    const owner = offlineOwner();
    const items = owner ? await readCopies(owner) : [];
    const changes = owner ? await readChanges(owner) : [];
    if (offlineOwner() !== owner) return;
    const completed = new Map(changes.filter((change) => change.complete).map((change) => [
      JSON.stringify([change.lessonId, change.version, change.chapter]), new Date(change.occurredAt).toISOString(),
    ]));
    setPending(changes.length > 0);
    setCopies((current) => items.map((item) => {
      const media = current?.find((copy) => copy.key === item.key && copy.data.version === item.data.version)?.media ?? item.media;
      const copy = { ...item, media };
      const date = completed.get(JSON.stringify([copy.data.lessonId, copy.data.version, copy.data.navigation.chapter]));
      return date ? { ...copy, data: withCompletedChapter(copy.data, date) } : copy;
    }));
    if (initial) {
      const matches = items.filter((copy) => copy.path === requested.get('path'));
      const anchor = requested.get('chapter') ?? readHash(window.location.hash).chapter;
      const exact = matches.find((copy) => copy.key === requested.get('copy'))
        ?? matches.find((copy) => copy.data.navigation.chapter === anchor);
      setSelected(exact?.key ?? (matches.length === 1 ? matches[0]!.key : null));
    }
  }, []);
  const sync = useCallback(async () => {
    const owner = offlineOwner();
    const user = ownerUser(owner);
    if (!owner || !user || !navigator.onLine) return;
    try {
      const current = await getCurrentUser();
      if (offlineOwner() !== owner) return;
      if (current.id !== user) {
        await clearOfflineReading();
      } else {
        setError(await syncOfflineProgress(user) ? '' : 'syncFailed');
      }
    } catch (cause) {
      if (cause instanceof ApiClientError && cause.status === 401 && offlineOwner() === owner) await clearOfflineReading();
      else setError('syncFailed');
    }
    await refresh();
  }, [refresh]);

  useEffect(() => {
    const pageOwner = offlineOwner();
    const failed = () => { setCopies([]); setError('localFailed'); };
    void refresh(true).then(sync).catch(failed);
    const connection = () => { setOnline(navigator.onLine); if (navigator.onLine) void sync().catch(failed); };
    const check = () => { if (document.visibilityState === 'visible') connection(); };
    const cleared = () => { setCopies([]); setSelected(null); setPending(false); };
    const storage = (event: StorageEvent) => {
      if (event.key === offlineOwnerKey || event.key === null) cleared();
    };
    window.addEventListener('online', connection);
    window.addEventListener('offline', connection);
    window.addEventListener('storage', storage);
    window.addEventListener('offline-reading-cleared', cleared);
    const shown = () => { if (offlineOwner() !== pageOwner) cleared(); else if (navigator.onLine) void sync().catch(failed); };
    window.addEventListener('pageshow', shown);
    document.addEventListener('visibilitychange', check);
    return () => {
      window.removeEventListener('online', connection);
      window.removeEventListener('offline', connection);
      window.removeEventListener('storage', storage);
      window.removeEventListener('offline-reading-cleared', cleared);
      window.removeEventListener('pageshow', shown);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh, sync]);

  const chapter = copies?.find((copy) => copy.key === selected);
  const locale = chapter?.locale ?? copies?.[0]?.locale;
  useEffect(() => {
    if (locale) { void i18n.changeLanguage(locale); document.documentElement.lang = locale; }
  }, [i18n, locale]);

  return <main style={{ padding: 'clamp(12px, 3vw, 24px)', maxWidth: 1200, marginInline: 'auto', overflowWrap: 'anywhere' }}>
    <div className="lr-no-print">
      {!online && <p role="status">{t('longreadOffline.noNetwork')}</p>}
      {error && <p role="alert">{t(`longreadOffline.${error}`)}{' '}{online && error === 'syncFailed' &&
        <button type="button" className={buttonClass} style={offlineButton} onClick={() => void sync()}>{t('longread.retry')}</button>}</p>}
      {pending && !online && <p role="status">{t('longreadOffline.pending')}</p>}
    </div>
    {chapter ? <>
      <nav className="lr-no-print" aria-label={t('longreadOffline.library')} style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <a className={buttonClass} style={offlineButton} href={offlineReaderPath}>{t('longreadOffline.library')}</a>
        {online && <a className={buttonClass} style={offlineButton} href={chapter.path}>{t('longreadOffline.openOnline')}</a>}
      </nav>
      <SavedChapter key={chapter.key} copy={chapter} sync={sync} onQueued={onQueued} />
    </> : <>
      <h1>{t('longreadOffline.library')}</h1>
      {copies === null ? <p role="status">{t('longreadReader.loading')}</p> : copies.length === 0 ? <p>{t('longreadOffline.empty')}</p> : <>
        <p role="status">{t('longreadOffline.downloaded', { size: formatMiB(copies.reduce((total, row) => total + row.bytes, 0), i18n.language) })}</p>
        <ul>{copies.map((copy) => <li key={copy.key}>
          <a href={`${offlineReaderPath}?path=${encodeURIComponent(copy.path)}&chapter=${encodeURIComponent(copy.data.navigation.chapter)}&copy=${encodeURIComponent(copy.key)}`}
            style={{ display: 'inline-flex', minHeight: 44, alignItems: 'center' }}>
            {copy.title} · {copy.data.chapters.find((item) => item.anchor === copy.data.navigation.chapter)?.title}
          </a>
        </li>)}</ul>
        <button type="button" className={buttonClass} style={offlineButton} onClick={() => {
          const owner = offlineOwner();
          if (owner) void removeCopies(owner).then(() => refresh()).catch(() => setError('localFailed'));
        }}>{t('longreadOffline.clear')}</button>
      </>}
      {online && <p><a href="/learn/materials">{t('longreadOffline.openOnline')}</a></p>}
    </>}
  </main>;
}

applyThemeSettings(getStoredThemeSettings());
initThemeMode();
createRoot(document.getElementById('root')!).render(<OfflineReader />);
