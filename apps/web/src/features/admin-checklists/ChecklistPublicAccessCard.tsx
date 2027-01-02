import type { CSSProperties, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { Button, InlineFeedback } from '../../shared/ui.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { PublicAccessAudience, PublicAccessOpen } from './ChecklistPublicAccessOpen.js';
import { publicAccessConfirmProps, publicAccessModeLabel } from './publicAccessTexts.js';
import { useChecklistPublicAccess } from './useChecklistPublicAccess.js';

const stack: CSSProperties = { display: 'grid', gap: 12, minWidth: 0 };

type Access = ReturnType<typeof useChecklistPublicAccess>;

function AccessSection({ children, t }: { children: ReactNode; t: TFunction }) {
  return (
    <section aria-label={t('admin.checklists.publicAccess.title', 'Access by link and QR code')} data-testid="public-access-card" style={stack}>
      <h4 style={{ margin: 0 }}>{t('admin.checklists.publicAccess.title', 'Access by link and QR code')}</h4>
      {children}
    </section>
  );
}

function AccessControls({ access, title, t }: { access: Access; title: string; t: TFunction }) {
  const { state, busy } = access;
  if (!state) return null;
  return (
    <>
      <PublicAccessAudience busy={busy} onPick={access.setPending} state={state} t={t} />
      {state.access !== 'off' && (
        <PublicAccessOpen busy={busy} copied={access.copied} link={access.link} onApply={access.apply} onCopy={access.copyLink}
          onPick={access.setPending} onSavePng={access.savePng} qr={access.qr} state={state} t={t} title={title} />
      )}
      {state.changedAt && (
        <small className="admin-form__hint">
          {t('admin.checklists.publicAccess.changed', 'Last changed {{when}}{{who}}', {
            when: new Date(state.changedAt).toLocaleString(),
            who: state.changedBy ? `, ${state.changedBy.name}` : '',
          })}
        </small>
      )}
    </>
  );
}

/**
 * PR 466: «Access by link and QR code» in the "Taking the checklist" card of a free sheet. One switch of the audience serves
 * both the link and the QR code. Only an administrator changes anything (the server enforces it too); everyone else sees the state.
 * The switch, the link and the reissue act at once (they are operations of their own, not part of the settings form's save),
 * each behind a confirmation that says what happens.
 */
export function ChecklistPublicAccessCard({ checklistId, title, savedAccessMode, status, isAdmin }: {
  checklistId: string;
  title: string;
  /** The saved values of the sheet: the entry follows what is stored, not what is typed in the form. */
  savedAccessMode: 'assigned' | 'free';
  status: 'draft' | 'published' | 'archived';
  isAdmin: boolean;
}) {
  const { t } = useTranslation();
  const access = useChecklistPublicAccess(checklistId, title, savedAccessMode, status, t);
  const { state, loadError, error, busy } = access;

  if (savedAccessMode !== 'free') {
    return <AccessSection t={t}><p className="admin-form__hint">{t('admin.checklists.publicAccess.notFree', 'Only a checklist with free access can be opened by a link. Save the free access mode first.')}</p></AccessSection>;
  }
  if (status !== 'published') {
    return <AccessSection t={t}><p className="admin-form__hint">{t('admin.checklists.publicAccess.notPublished', 'The link and the QR code are available once the checklist is published. Moving it to a draft or archive switches them off.')}</p></AccessSection>;
  }

  return (
    <AccessSection t={t}>
      {loadError && <InlineFeedback tone="error" action={<Button size="sm" variant="secondary" onClick={() => void access.load()}>{t('admin.checklists.publicAccess.retry', 'Try again')}</Button>}>{loadError}</InlineFeedback>}
      {!state && !loadError && <p className="admin-form__hint" role="status">{t('admin.checklists.publicAccess.loading', 'Loading…')}</p>}
      {state && !isAdmin && (
        <p className="admin-form__hint" data-testid="public-access-readonly">
          {t('admin.checklists.publicAccess.readOnly', 'Access by link: {{mode}}. Only an administrator can change it.', { mode: publicAccessModeLabel(t, state.access) })}
        </p>
      )}
      {isAdmin && <AccessControls access={access} t={t} title={title} />}
      {error && <InlineFeedback tone="error">{error}</InlineFeedback>}
      <ConfirmDialog
        {...publicAccessConfirmProps(t, access.pending)}
        busy={busy}
        cancelLabel={t('admin.checklists.cancel', 'Cancel')}
        onCancel={() => access.setPending(null)}
        onConfirm={() => void access.confirmPending()}
      />
    </AccessSection>
  );
}
