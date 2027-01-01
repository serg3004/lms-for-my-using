import { AppearanceBlock } from '../../shared/AppearanceBlock.js';
import { ChecklistPhotoStrip } from '../../shared/ChecklistPhotoStrip.js';
import { RichDescription } from '../../shared/RichDescription.js';
import { Button, InlineFeedback } from '../../shared/ui.js';
import { PastSessions } from '../ChecklistSessionHistory.js';
import { COLORS } from './colors.js';
import { ConductFeedback } from './ConductFeedback.js';
import { ConductHeader } from './ConductHeader.js';
import { ConductResult } from './ConductResult.js';
import { ConductRun } from './ConductRun.js';
import type { ConductView } from './conductView.js';

/** Somebody else changed the session: nothing can be saved over it until it is read again. */
export function ConductConflict({ v }: { v: ConductView }) {
  const { t } = v;
  return <div style={{ maxWidth: 480, margin: '0 auto', padding: '24px 16px' }}>
    <InlineFeedback
      tone="error"
      title={t('checklistSessions.conduct.staleTitle', 'This session changed elsewhere')}
      action={
        <Button type="button" size="sm" onClick={() => { v.status.setConflict(false); void v.onReload(); }}>
          {t('checklistSessions.conduct.reload', 'Reload')}
        </Button>
      }
    >
      {t('checklistSessions.conduct.staleMessage', 'Someone else updated this session. Reload to see the latest state before continuing.')}
    </InlineFeedback>
  </div>;
}

/** Back to the list, the name of the screen and what this session is about. */
function ConductTop({ v }: { v: ConductView }) {
  const { t, checklist, session, instance } = v;
  const running = session.status === 'in_progress' || session.status === 'paused';
  const photos = checklist.showSheetPhotos !== false ? checklist.photos : undefined;
  return <>
    <button type="button" onClick={v.onBack} disabled={v.status.navigationLocked}
      style={{ border: 'none', background: 'none', color: COLORS.primary, fontWeight: 600, cursor: 'pointer', padding: '8px 0', minHeight: 44 }}>
      ← {t('checklistSessions.conduct.backToList', 'My sessions')}
    </button>
    <p style={{ margin: '4px 0 0', fontSize: 11, fontWeight: 700, letterSpacing: '.04em', textTransform: 'uppercase', color: COLORS.primary }}>
      {t('checklistSessions.conduct.eyebrow', 'Workplace training')}
    </p>
    <h1 style={{ margin: '2px 0 0', fontSize: 20 }}>{t('checklistSessions.conduct.screenTitle', 'Conduct session')}</h1>
    <AppearanceBlock appearance={checklist.appearance} kind="header" style={{ marginTop: 8 }}>
      {/* PR 421/445: the sheet's extra pictures stay at hand during the pass, first, above the sheet's title. */}
      {running && photos && photos.length > 0 && <ChecklistPhotoStrip checklistId={checklist.id} photos={photos} title={checklist.title} collapsible />}
      <ConductHeader session={session} instance={instance} t={t} />
      {instance.checklist?.description && <p><RichDescription value={instance.checklist.description} /></p>}
    </AppearanceBlock>
  </>;
}

/** Errors, the note about the place and, before the start, the button and the earlier checks. */
function ConductNotices({ v }: { v: ConductView }) {
  const { t, session } = v;
  const { error, geoNotice, busy } = v.status;
  return <>
    {error && (
      <p role="alert" style={{ color: 'var(--color-danger)', fontSize: 13 }}>
        {error}
      </p>
    )}
    {geoNotice && <InlineFeedback tone={geoNotice.tone}>{geoNotice.message}</InlineFeedback>}
    {session.status === 'scheduled' && (
      <Button type="button" disabled={busy} onClick={() => void v.transition('start')} style={{ width: '100%', minHeight: 44, marginTop: 12 }}>
        {t('checklistSessions.conduct.start', 'Start session')}
      </Button>
    )}
    {session.status === 'scheduled' && <PastSessions session={session} t={t} />}
  </>;
}

export function ConductBody({ v }: { v: ConductView }) {
  const { session } = v;
  return <div style={{ maxWidth: 480, margin: '0 auto', padding: '12px 12px 32px' }}>
    <ConductTop v={v} />
    <ConductNotices v={v} />
    {(session.status === 'in_progress' || session.status === 'paused') && <ConductRun v={v} />}
    {session.status === 'completed' && v.feedback.enabled && <ConductFeedback v={v} editable={false} />}
    {session.status === 'completed' && <ConductResult v={v} />}
  </div>;
}
