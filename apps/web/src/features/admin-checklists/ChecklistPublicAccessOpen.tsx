import type { CSSProperties } from 'react';
import type { TFunction } from 'i18next';

import type { ChecklistPublicAccessState, ChecklistPublicAccessUpdate } from '../../shared/api/types.js';
import { Button, InlineFeedback } from '../../shared/ui.js';
import { ChecklistCheckboxOption } from './ChecklistHelpTip.js';
import { publicAccessModeHint, publicAccessModeLabel, type PendingPublicAccess } from './publicAccessTexts.js';
import { downloadQrSvg } from './publicQr.js';

const row: CSSProperties = { display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center', minWidth: 0 };
const radioRow: CSSProperties = { display: 'flex', gap: 10, alignItems: 'flex-start', minWidth: 0, fontSize: 13.5 };

/** Who may take the checklist by the link; picking another audience asks for a confirmation first. */
export function PublicAccessAudience({ state, busy, onPick, t }: {
  state: ChecklistPublicAccessState; busy: boolean; onPick: (pending: PendingPublicAccess) => void; t: TFunction;
}) {
  return (
    <>
      <fieldset disabled={busy} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 8, minWidth: 0 }}>
        <legend className="admin-form__hint" style={{ padding: 0 }}>{t('admin.checklists.publicAccess.audience', 'Who can take the checklist by the link or the QR code')}</legend>
        {(['off', 'registered', 'everyone'] as const).map((mode) => (
          <label key={mode} style={radioRow}>
            <input checked={state.access === mode} name="checklist-public-access" onChange={() => { if (state.access !== mode) onPick({ kind: 'access', access: mode }); }} style={{ marginTop: 3 }} type="radio" value={mode} />
            <span><strong>{publicAccessModeLabel(t, mode)}</strong><br /><small className="admin-form__hint">{publicAccessModeHint(t, mode)}</small></span>
          </label>
        ))}
      </fieldset>
      {state.access === 'everyone' && (
        <InlineFeedback tone="warning" title={t('admin.checklists.publicAccess.warningTitle', 'The checklist is open to anyone with the link')}>
          {t('admin.checklists.publicAccess.warning', 'Answers are accepted without an account. A picture code and a limit of passes per day protect the link; review the results and reissue the link if it gets to the wrong people.')}
        </InlineFeedback>
      )}
    </>
  );
}

type ShareProps = {
  link: string | null; qr: string | null; copied: boolean; title: string;
  onCopy: () => Promise<void>; onSavePng: () => Promise<void>; t: TFunction;
};

function PublicAccessShare({ link, qr, copied, title, onCopy, onSavePng, t }: ShareProps) {
  return (
    <>
      <div className="admin-form__field" style={{ display: 'grid', gap: 4, minWidth: 0 }}>
        <label htmlFor="checklist-public-link">{t('admin.checklists.publicAccess.link', 'Link')}</label>
        <div style={row}>
          <input id="checklist-public-link" onFocus={(event) => event.currentTarget.select()} readOnly style={{ flex: '1 1 260px', minWidth: 0 }} value={link ?? ''} />
          <Button onClick={() => void onCopy()} size="sm" type="button" variant="secondary">{copied ? t('admin.checklists.publicAccess.copied', 'Copied') : t('admin.checklists.publicAccess.copy', 'Copy')}</Button>
        </div>
      </div>
      <div style={{ display: 'grid', gap: 8, justifyItems: 'start', minWidth: 0 }}>
        <span className="admin-form__hint">{t('admin.checklists.publicAccess.qr', 'QR code')}</span>
        {qr && (
          <div data-testid="public-access-qr" style={{ width: 'min(100%, 192px)', lineHeight: 0, border: '1px solid var(--color-border, #d4d4d8)' }}>
            <img alt={t('admin.checklists.publicAccess.qr', 'QR code')} src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(qr)}`} style={{ width: '100%', height: 'auto', display: 'block' }} />
          </div>
        )}
        <div style={row}>
          <Button onClick={() => void onSavePng()} size="sm" type="button" variant="secondary">{t('admin.checklists.publicAccess.downloadPng', 'Download PNG')}</Button>
          <Button onClick={() => link && downloadQrSvg(link, title)} size="sm" type="button" variant="secondary">{t('admin.checklists.publicAccess.downloadSvg', 'Download SVG')}</Button>
        </div>
      </div>
    </>
  );
}

type GuestProps = {
  state: ChecklistPublicAccessState; busy: boolean;
  onApply: (input: ChecklistPublicAccessUpdate) => Promise<void>; t: TFunction;
};

function PublicAccessGuestOptions({ state, busy, onApply, t }: GuestProps) {
  return (
    <>
      <label htmlFor="checklist-guest-name" style={{ display: 'grid', gap: 4, minWidth: 0 }}>
        <span>{t('admin.checklists.publicAccess.guestName', 'Guest name')}</span>
        <select disabled={busy} id="checklist-guest-name" onChange={(event) => void onApply({ guestNameRequired: event.target.value === 'required' })} value={state.guestNameRequired ? 'required' : 'optional'}>
          <option value="required">{t('admin.checklists.publicAccess.guestNameRequired', 'Required')}</option>
          <option value="optional">{t('admin.checklists.publicAccess.guestNameOptional', 'Optional')}</option>
        </select>
      </label>
      <ChecklistCheckboxOption
        checked={state.guestPhotosAllowed}
        disabled={busy}
        hint={t('admin.checklists.publicAccess.guestPhotosHint', 'Off by default: guests answer without attaching photos.')}
        label={t('admin.checklists.publicAccess.guestPhotos', 'Allow guests to attach photos')}
        onChange={(checked) => void onApply({ guestPhotosAllowed: checked })}
      />
    </>
  );
}

function PublicAccessDailyLimit({ state, busy, onApply, t }: GuestProps) {
  return (
    <label htmlFor="checklist-public-daily-limit" style={{ display: 'grid', gap: 4, minWidth: 0 }}>
      <span>{t('admin.checklists.publicAccess.dailyLimit', 'Guest passes per day')}</span>
      <input defaultValue={state.dailyLimit} disabled={busy} id="checklist-public-daily-limit" key={state.dailyLimit} max={10000} min={1}
        onBlur={(event) => { const value = Number(event.target.value); if (Number.isInteger(value) && value >= 1 && value <= 10000 && value !== state.dailyLimit) void onApply({ dailyLimit: value }); else event.target.value = String(state.dailyLimit); }}
        style={{ maxWidth: 160 }} type="number" />
      <small className="admin-form__hint">{t('admin.checklists.publicAccess.dailyLimitHint', 'When it is reached, new guests are told to try tomorrow.')}</small>
    </label>
  );
}

/** The part shown while the entry is on: link, QR code, guest rules and the reissue. */
export function PublicAccessOpen({ state, busy, onApply, onPick, t, ...share }: ShareProps & GuestProps & { onPick: (pending: PendingPublicAccess) => void }) {
  return (
    <>
      <PublicAccessShare {...share} t={t} />
      {state.access === 'everyone' && <PublicAccessGuestOptions busy={busy} onApply={onApply} state={state} t={t} />}
      <PublicAccessDailyLimit busy={busy} onApply={onApply} state={state} t={t} />
      <div style={row}>
        <Button disabled={busy} onClick={() => onPick({ kind: 'reissue' })} size="sm" type="button" variant="danger">{t('admin.checklists.publicAccess.reissue', 'Reissue the link')}</Button>
      </div>
    </>
  );
}
