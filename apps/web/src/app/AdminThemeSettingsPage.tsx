import { LOOK_COLOR_MODES, LOOK_DENSITIES, LOOK_FONT_SIZES, LOOK_ICONS, LOOK_SIDEBAR_STYLES, LOOK_SWATCHES } from '@lms/shared/org-look';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import { ActivationQrSheet } from '../features/admin-users/ActivationQrSheet.js';
import { FileButton } from '../features/appearance/FileButton.js';
import { StartPagesSettings } from '../features/appearance/StartPagesSettings.js';
import { AdminPageHeader, AdminPageLayout, ShellIcon, type AdminNavItem } from '../shared/adminPage.js';
import { exportLook, parseLook } from '../shared/lookDocument.js';
import { LineIcon } from '../shared/lineIcons.js';
import { SaveBar, SettingsCard } from '../shared/settingsParts.js';
import { useSession } from '../shared/session.js';
import {
  contrastRatio,
  darken,
  defaultThemeSettings,
  fetchOrganizationThemeSettings,
  getStoredThemeSettings,
  isHexColor,
  readablePrimary,
  saveOrganizationThemeSettings,
  sidebarColors,
  uploadOrganizationThemeLogo,
  type ThemeSettings,
} from '../shared/theme.js';

type Tab = 'main' | 'start' | 'io';
const TABS: readonly Tab[] = ['main', 'start', 'io'];

/** What is saved: the sidebar colours always follow the chosen sidebar style and the main colour. */
const resolved = (settings: ThemeSettings): ThemeSettings => ({ ...settings, ...sidebarColors(settings.sidebarStyle ?? 'dark', settings.colorPrimary) });
const comparable = (settings: ThemeSettings) => JSON.stringify(resolved({ ...settings, logoUrl: undefined }));

function Segments<T extends string>({ label, values, current, name, onPick }: { label: string; values: readonly T[]; current: T; name: (value: T) => string; onPick: (value: T) => void }) {
  return (
    <div className="admin-form__field" role="group" aria-label={label}>
      <span className="lk-label">{label}</span>
      <div className="as-seg">
        {values.map((value) => (
          <button aria-pressed={current === value} className={current === value ? 'as-seg__on' : undefined} key={value} onClick={() => onPick(value)} type="button">{name(value)}</button>
        ))}
      </div>
    </div>
  );
}

/** Whether the chosen colour can be read as it is, and if not, which shade the app paints instead. */
function ContrastNote({ colour }: { colour: string }) {
  const { t } = useTranslation();
  const hex = isHexColor(colour);
  const shade = readablePrimary(colour);
  const readable = hex && shade === colour.toLowerCase();
  const text = !hex ? t('look.hexInvalid') : readable ? t('look.contrastOk', { ratio: contrastRatio(colour, '#ffffff').toFixed(1) }) : t('look.contrastBad', { shade });
  return <p className={`rp-note lk-contrast rp-note--${readable ? 'ok' : 'error'}`} role="status"><LineIcon name={readable ? 'check' : 'alert'} size={16} /><span>{text}</span></p>;
}

/** A small copy of the app that follows the draft: menu, button, card and link in the chosen colours. */
function Preview({ settings }: { settings: ThemeSettings }) {
  const { t } = useTranslation();
  const look = resolved(settings);
  // The preview shows what the app will really paint: a colour too light for text is darkened.
  const accent = readablePrimary(look.colorPrimary);
  const text: CSSProperties = { margin: 0, color: 'inherit' };
  return (
    <section aria-label={t('look.previewTitle')} className="admin-card pp-sticky" style={{ display: 'grid', gap: 12 }}>
      <div><h2 style={{ margin: 0, fontSize: 16 }}>{t('look.previewTitle')}</h2><small className="rp-muted">{t('look.previewSub')}</small></div>
      <div aria-hidden="true" className="lk-preview" style={{ display: 'grid', gridTemplateColumns: '38% 1fr', border: `1px solid ${look.colorBorder}`, borderRadius: 12, overflow: 'hidden', background: look.colorBackground, color: look.colorText, fontSize: 12 }}>
        <div style={{ background: look.adminSidebarBackground, color: look.adminSidebarText, padding: 10, display: 'grid', gap: 6, alignContent: 'start' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <span style={{ background: accent, color: '#ffffff', borderRadius: 6, padding: 4, display: 'grid' }}>{look.logoUrl ? <img alt="" height="16" src={look.logoUrl} width="16" /> : <ShellIcon name={look.icon ?? 'cap'} />}</span>
            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{look.platformName || '…'}</span>
          </div>
          {[t('look.previewDash'), t('look.previewCourses'), t('look.previewUsers')].map((item, index) => (
            <span key={item} style={{ padding: '5px 8px', borderRadius: 6, background: index === 1 ? `color-mix(in srgb, ${accent} 40%, transparent)` : 'transparent', color: index === 1 ? look.adminSidebarText : look.adminSidebarTextMuted }}>{item}</span>
          ))}
        </div>
        <div style={{ padding: 10, display: 'grid', gap: 8 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
            <b>{t('look.previewCourses')}</b>
            <span style={{ background: accent, color: '#ffffff', borderRadius: 9, padding: '6px 10px', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 6 }}><LineIcon name="plus" size={13} />{t('look.previewButton')}</span>
          </div>
          <div style={{ background: look.colorSurface, border: `1px solid ${look.colorBorder}`, borderRadius: 8, padding: 8, display: 'grid', gap: 4 }}>
            <b>{t('look.previewCourse')}</b>
            <small style={{ color: look.colorTextMuted }}>{t('look.previewMeta')}</small>
            <div style={{ height: 6, borderRadius: 3, background: look.colorBorder }}><div style={{ width: '57%', height: '100%', borderRadius: 3, background: accent }} /></div>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              <span style={{ background: `color-mix(in srgb, ${accent} 12%, ${look.colorSurface})`, color: accent, borderRadius: 5, padding: '1px 6px' }}>{t('look.previewTag')}</span>
              <span className="lk-done">{t('look.previewDone')}</span>
            </div>
          </div>
          <p style={text}>{t('look.previewLink')} <u style={{ color: accent }}>{t('look.previewOpen')}</u></p>
        </div>
      </div>
    </section>
  );
}

/** Stage 27.20: «Оформление»: name, icon, colour, mode, sidebar, density and text size of the whole organization, with a live preview. */
export function AdminThemeSettingsPage() {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const organizationId = currentUser!.organizationId;
  const [saved, setSaved] = useState<ThemeSettings>(() => getStoredThemeSettings());
  const [draft, setDraft] = useState<ThemeSettings>(() => getStoredThemeSettings());
  const [hexText, setHexText] = useState(() => getStoredThemeSettings().colorPrimary);
  const [tab, setTab] = useState<Tab>('main');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const [ioText, setIoText] = useState('');
  const [ioNote, setIoNote] = useState('');

  useEffect(() => {
    let alive = true;
    fetchOrganizationThemeSettings(organizationId)
      .then((loaded) => { if (alive) { setSaved(loaded); setDraft(loaded); setHexText(loaded.colorPrimary); } })
      .catch(() => { if (alive) setMessage({ tone: 'error', text: t('look.loadError') }); });
    return () => { alive = false; };
  }, [organizationId, t]);

  const dirty = comparable(draft) !== comparable(saved);
  const exportText = useMemo(() => exportLook(resolved(draft)), [draft]);
  const navItems: AdminNavItem[] = [{ label: t('look.navTitle'), href: '/admin/appearance', isCurrent: true }];
  const patch = (changes: Partial<ThemeSettings>) => { setDraft((current) => ({ ...current, ...changes })); setMessage(null); };
  const setColor = (hex: string) => { patch({ colorPrimary: hex, colorPrimaryHover: darken(hex, 0.12) }); setHexText(hex); };

  async function save() {
    if (!draft.platformName.trim()) { setMessage({ tone: 'error', text: t('look.nameEmpty') }); return; }
    if (!isHexColor(draft.colorPrimary)) { setMessage({ tone: 'error', text: t('look.hexInvalid') }); return; }
    setBusy(true);
    try {
      const body: ThemeSettings = resolved({ ...draft, platformName: draft.platformName.trim() });
      delete body.logoUrl;
      const next = await saveOrganizationThemeSettings(organizationId, body);
      setSaved(next); setDraft(next); setHexText(next.colorPrimary);
      setMessage({ tone: 'ok', text: t('look.saved') });
    } catch {
      setMessage({ tone: 'error', text: t('look.saveError') });
    } finally {
      setBusy(false);
    }
  }

  async function uploadLogo(file: File) {
    setBusy(true);
    try {
      const next = await uploadOrganizationThemeLogo(organizationId, file);
      setSaved((current) => ({ ...current, logoObjectKey: next.logoObjectKey, logoUrl: next.logoUrl }));
      setDraft((current) => ({ ...current, logoObjectKey: next.logoObjectKey, logoUrl: next.logoUrl }));
      setMessage({ tone: 'ok', text: t('look.logoUploaded') });
    } catch {
      setMessage({ tone: 'error', text: t('look.logoError') });
    } finally {
      setBusy(false);
    }
  }

  function standard() {
    setDraft({ ...defaultThemeSettings, ...(saved.logoObjectKey ? { logoObjectKey: saved.logoObjectKey } : {}), ...(saved.logoUrl ? { logoUrl: saved.logoUrl } : {}) });
    setHexText(defaultThemeSettings.colorPrimary);
    setMessage({ tone: 'ok', text: t('look.standardApplied') });
  }

  function applyImport() {
    const next = parseLook(ioText, draft);
    if (!next) { setIoNote(t('look.importBad')); return; }
    setDraft(next); setHexText(next.colorPrimary); setIoNote(t('look.importOk')); setMessage(null);
  }

  async function copy() {
    try { await navigator.clipboard.writeText(exportText); setIoNote(t('look.copied')); } catch { setIoNote(t('look.copyFailed')); }
  }

  const accent = isHexColor(draft.colorPrimary) ? draft.colorPrimary : defaultThemeSettings.colorPrimary;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="pp-page lk-page">
      <AdminPageHeader
        action={(
          <div className="admin-header-actions">
            {currentUser?.roles.includes('admin') ? <ActivationQrSheet shared /> : null}
            <button className="admin-btn admin-btn--secondary" onClick={standard} type="button"><LineIcon name="refresh" size={16} /> {t('look.standard')}</button>
          </div>
        )}
        eyebrow={t('look.eyebrow')}
        subtitle={t('look.subtitle')}
        title={t('look.title')}
      />
      <div aria-label={t('look.title')} className="as-seg lk-tabs" role="tablist">
        {TABS.map((id) => (
          <button aria-controls="admin-theme-panel" aria-selected={tab === id} className={tab === id ? 'as-seg__on' : undefined} id={`admin-theme-tab-${id}`} key={id} onClick={() => setTab(id)} role="tab" type="button">{t(`look.tabs.${id}`)}</button>
        ))}
      </div>
      <section aria-labelledby={`admin-theme-tab-${tab}`} id="admin-theme-panel" role="tabpanel">
        {tab === 'main' ? (
          <>
            <div className="pp-grid">
              <div className="pp-col">
                <SettingsCard title={t('look.orgTitle')}>
                  <div className="admin-form__field">
                    <label htmlFor="look-name">{t('look.menuName')}</label>
                    <input id="look-name" maxLength={28} onChange={(event) => patch({ platformName: event.target.value })} value={draft.platformName} />
                  </div>
                  <div className="admin-form__field" role="group" aria-label={t('look.icon')}>
                    <span className="lk-label">{t('look.icon')}</span>
                    <div className="lk-row">
                      {LOOK_ICONS.map((icon) => (
                        <button aria-label={`${t('look.icon')} ${icon}: ${t(`look.iconName.${icon}`)}`} aria-pressed={(draft.icon ?? 'cap') === icon} className="lk-pick" key={icon} onClick={() => patch({ icon })} style={(draft.icon ?? 'cap') === icon ? { background: accent, borderColor: 'transparent', color: '#fff' } : undefined} title={t(`look.iconName.${icon}`)} type="button"><ShellIcon name={icon} /></button>
                      ))}
                      <FileButton accept="image/png,image/jpeg,image/webp,image/gif" compact disabled={busy} label={t('look.logo')} onFile={(file) => void uploadLogo(file)} />
                    </div>
                  </div>
                </SettingsCard>
                <SettingsCard title={t('look.colorTitle')}>
                  <div className="admin-form__field" role="group" aria-label={t('look.mainColor')}>
                    <span className="lk-label">{t('look.mainColor')}</span>
                    <div className="lk-row">
                      {LOOK_SWATCHES.map((swatch) => (
                        <button aria-label={t(`look.swatch.${swatch.id}`)} aria-pressed={draft.colorPrimary.toLowerCase() === swatch.hex} className="lk-pick lk-pick--round" key={swatch.id} onClick={() => setColor(swatch.hex)} style={{ background: swatch.hex }} title={t(`look.swatch.${swatch.id}`)} type="button">{draft.colorPrimary.toLowerCase() === swatch.hex ? '✓' : ''}</button>
                      ))}
                    </div>
                  </div>
                  <div className="admin-form__field">
                    <label htmlFor="look-hex">{t('look.customColor')}</label>
                    <div className="lk-row">
                      <input aria-label={t('look.pickColor')} className="lk-color" onChange={(event) => setColor(event.target.value)} type="color" value={accent} />
                      <input aria-label={t('look.hexLabel')} id="look-hex" maxLength={7} onChange={(event) => { const value = event.target.value; setHexText(value); if (isHexColor(value)) { patch({ colorPrimary: value.toLowerCase(), colorPrimaryHover: darken(value, 0.12) }); } else patch({ colorPrimary: value }); }} style={{ maxWidth: 140 }} value={hexText} />
                    </div>
                  </div>
                  <ContrastNote colour={draft.colorPrimary} />
                </SettingsCard>
                <SettingsCard title={t('look.viewTitle')}>
                  <Segments current={draft.colorMode ?? 'system'} label={t('look.defaultTheme')} name={(value) => t(`look.mode.${value}`)} onPick={(colorMode) => patch({ colorMode })} values={LOOK_COLOR_MODES} />
                  <Segments current={draft.sidebarStyle ?? 'dark'} label={t('look.sidebar')} name={(value) => t(`look.sidebarStyle.${value}`)} onPick={(sidebarStyle) => patch({ sidebarStyle })} values={LOOK_SIDEBAR_STYLES} />
                  <Segments current={draft.density ?? 'normal'} label={t('look.density')} name={(value) => t(`look.densityName.${value}`)} onPick={(density) => patch({ density })} values={LOOK_DENSITIES} />
                  <Segments current={draft.fontSize ?? 'normal'} label={t('look.fontSize')} name={(value) => t(`look.fontName.${value}`)} onPick={(fontSize) => patch({ fontSize })} values={LOOK_FONT_SIZES} />
                </SettingsCard>
              </div>
              <div className="pp-col"><Preview settings={draft} /></div>
            </div>
            {message ? <p className={`rp-note${message.tone === 'error' ? ' rp-note--error' : ''}`} role={message.tone === 'error' ? 'alert' : 'status'}>{message.text}</p> : null}
            <SaveBar busy={busy} dirty={dirty} onCancel={() => { setDraft(saved); setHexText(saved.colorPrimary); setMessage(null); }} onSave={() => void save()} />
          </>
        ) : null}
        {tab === 'start' ? <StartPagesSettings organizationId={organizationId} /> : null}
        {tab === 'io' ? (
          <div className="pp-col">
            <SettingsCard subtitle={t('look.exportHint')} title={t('look.exportTitle')}>
              <textarea aria-label={t('look.jsonLabel')} readOnly rows={10} value={exportText} />
              <div><button className="admin-btn admin-btn--secondary" onClick={() => void copy()} type="button">{t('look.copy')}</button></div>
            </SettingsCard>
            <SettingsCard subtitle={t('look.importHint')} title={t('look.importTitle')}>
              <textarea aria-label={t('look.importTitle')} onChange={(event) => { setIoText(event.target.value); setIoNote(''); }} placeholder="{ }" rows={8} value={ioText} />
              <div><button className="admin-btn admin-btn--primary" disabled={!ioText.trim()} onClick={applyImport} type="button">{t('look.apply')}</button></div>
            </SettingsCard>
            {ioNote ? <p className="rp-note" role="status">{ioNote}</p> : null}
            {dirty ? <SaveBar busy={busy} dirty={dirty} onCancel={() => { setDraft(saved); setMessage(null); setIoNote(''); }} onSave={() => void save()} /> : null}
          </div>
        ) : null}
      </section>
      </div>
    </AdminPageLayout>
  );
}
