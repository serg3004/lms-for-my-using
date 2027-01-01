import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import {
  START_PAGES,
  emptyStartBackgrounds,
  fetchAdminStartBackgrounds,
  removeStartBackground,
  saveStartBackgroundDim,
  startPageStyle,
  uploadStartBackground,
  type StartBackgroundTarget,
  type StartBackgrounds,
} from '../../shared/startPages.js';
import { FileButton } from '../../shared/FileButton.js';

const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';

/** PR 617: the "Start pages" tab: one picture for all start pages and, if wanted, an own picture for sign-in, activation and badge sign-in. */
export function StartPagesSettings({ organizationId }: { organizationId: string }) {
  const { t } = useTranslation();
  const [backgrounds, setBackgrounds] = useState<StartBackgrounds>(emptyStartBackgrounds);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [dim, setDim] = useState(emptyStartBackgrounds.dim);

  useEffect(() => {
    let active = true;
    void fetchAdminStartBackgrounds(organizationId)
      .then((loaded) => { if (active) { setBackgrounds(loaded); setDim(loaded.dim); } })
      .catch(() => { if (active) setMessage(t('startPages.appearance.start.error')); });
    return () => { active = false; };
  }, [organizationId, t]);

  async function run(action: () => Promise<StartBackgrounds>, done: string) {
    setBusy(true);
    try {
      const next = await action();
      setBackgrounds(next);
      setDim(next.dim);
      setMessage(t(done));
    } catch {
      setMessage(t('startPages.appearance.start.error'));
    } finally {
      setBusy(false);
    }
  }

  const upload = (target: StartBackgroundTarget) => (file: File) => run(() => uploadStartBackground(organizationId, target, file), 'startPages.appearance.start.uploaded');
  const remove = (target: StartBackgroundTarget) => run(() => removeStartBackground(organizationId, target), 'startPages.appearance.start.removed');
  const preview = backgrounds.login ?? backgrounds.all;

  function slot(target: StartBackgroundTarget, title: string) {
    const image = backgrounds[target];
    return (
      <div className="start-pages__slot" key={target}>
        <h3>{title}</h3>
        <div className="start-pages__thumb" aria-hidden={image ? undefined : true} style={startPageStyle(image, dim) ?? undefined}>
          {image ? null : <span>{t('startPages.appearance.start.empty')}</span>}
        </div>
        <div className="start-pages__actions">
          <FileButton accept={IMAGE_TYPES} disabled={busy} fileName={image ? t('startPages.appearance.start.uploaded') : null} label={t(image ? 'startPages.appearance.start.replace' : 'startPages.appearance.start.choose')} onFile={(file) => void upload(target)(file)} />
          {image ? <button className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => void remove(target)} type="button">{t('startPages.appearance.start.remove')}</button> : null}
        </div>
      </div>
    );
  }

  return (
    <section className="admin-card start-pages">
      <h2>{t('startPages.appearance.start.title')}</h2>
      <p className="admin-theme-settings__hint">{t('startPages.appearance.start.hint')}</p>
      {slot('all', t('startPages.appearance.start.all'))}
      <h3>{t('startPages.appearance.start.perPage')}</h3>
      <div className="start-pages__grid">
        {START_PAGES.map((page) => slot(page, t(`startPages.appearance.start.pages.${page}`)))}
      </div>
      <label className="start-pages__dim">
        {t('startPages.appearance.start.dim', { value: dim })}
        <input
          disabled={busy}
          max={80}
          min={0}
          onChange={(event) => setDim(Number(event.target.value))}
          onKeyUp={() => { if (dim !== backgrounds.dim) void run(() => saveStartBackgroundDim(organizationId, dim), 'startPages.appearance.start.saved'); }}
          onMouseUp={() => { if (dim !== backgrounds.dim) void run(() => saveStartBackgroundDim(organizationId, dim), 'startPages.appearance.start.saved'); }}
          onTouchEnd={() => { if (dim !== backgrounds.dim) void run(() => saveStartBackgroundDim(organizationId, dim), 'startPages.appearance.start.saved'); }}
          type="range"
          value={dim}
        />
      </label>
      {preview ? <div className="start-pages__preview" style={startPageStyle(preview, dim) ?? undefined} aria-hidden="true" /> : null}
      <p className="admin-theme-settings__status" role="status">{message}</p>
    </section>
  );
}
