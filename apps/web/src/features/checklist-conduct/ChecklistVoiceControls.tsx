import type { TFunction } from 'i18next';

import { formatVoiceClock, type VoiceRecording } from './checklistVoice.js';

type BarProps = {
  id: string; recording: boolean; busy: boolean; full: boolean; elapsed: number; maxMs: number; perComment: number;
  onStart: () => void; onStop: () => void; t: TFunction;
};

/** The button that starts and stops a recording, with the timer. */
export function ChecklistVoiceRecordBar({ id, recording, busy, full, elapsed, maxMs, perComment, onStart, onStop, t }: BarProps) {
  return (
    <div style={{ alignItems: 'center', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <button
        aria-pressed={recording}
        className={`ds-button ${recording ? 'ds-button--primary' : 'ds-button--secondary'} ds-button--sm`}
        disabled={busy || (!recording && full)}
        id={id}
        onClick={() => (recording ? onStop() : onStart())}
        style={{ minHeight: 44, minWidth: 44 }}
        type="button"
      >
        <span aria-hidden="true">{recording ? '■' : '🎙'}</span>{' '}
        {recording ? t('voiceNote.stop', 'Stop recording') : t('voiceNote.start', 'Record sound')}
      </button>
      {recording && (
        <span aria-hidden="true" style={{ color: 'var(--color-danger)', fontVariantNumeric: 'tabular-nums' }}>● {formatVoiceClock(elapsed)} / {formatVoiceClock(maxMs)}</span>
      )}
      {!recording && full && <span>{t('voiceNote.full', 'There are already {{max}} recordings here. Delete one to add another.', { max: perComment })}</span>}
    </div>
  );
}

type PreviewProps = {
  recording: VoiceRecording; url: string; sending: boolean; full: boolean;
  onSend: () => void; onRerecord: () => void; onDiscard: () => void; t: TFunction;
};

/** The new recording, to listen to before it is sent. */
export function ChecklistVoicePreview({ recording, url, sending, full, onSend, onRerecord, onDiscard, t }: PreviewProps) {
  return (
    <div style={{ display: 'grid', gap: 8 }}>
      <p style={{ margin: 0 }}>{t('voiceNote.previewTitle', 'Listen before sending ({{time}})', { time: formatVoiceClock(recording.durationMs) })}</p>
      <audio aria-label={t('voiceNote.previewLabel', 'New recording, not sent yet')} controls src={url} style={{ maxWidth: '100%', minWidth: 0 }} />
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        <button className="ds-button ds-button--primary ds-button--sm" disabled={sending || full} onClick={onSend} style={{ minHeight: 44 }} type="button">
          {sending ? t('voiceNote.sending', 'Sending…') : t('voiceNote.send', 'Send')}
        </button>
        <button className="ds-button ds-button--secondary ds-button--sm" disabled={sending} onClick={onRerecord} style={{ minHeight: 44 }} type="button">{t('voiceNote.rerecord', 'Record again')}</button>
        <button className="ds-button ds-button--secondary ds-button--sm" disabled={sending} onClick={onDiscard} style={{ minHeight: 44 }} type="button">{t('voiceNote.discard', 'Discard')}</button>
      </div>
    </div>
  );
}
