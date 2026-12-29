import { useEffect, useId, useRef, useState } from 'react';
import { RichTextField } from '../../shared/RichTextField.js';
import { useTranslation } from 'react-i18next';
import { MAX_LONGREAD_TRANSCRIPT_LENGTH, vttCueText, type LongreadAudio, type LongreadVideo, type LongreadEmbed, type LongreadTranscript } from '@lms/shared/longread-media';
import { resolveLongreadEmbed } from '../../shared/api/longreads.js';
import { FileStatus, UploadPicker } from '../longread-files/FileEditors.js';
import { LongreadMediaContext, MediaImage } from '../longread-files/Media.js';
import { VideoQuestionsEditor } from './VideoQuestionsEditor.js';
import { MediaPlayer, EmbeddedVideo } from './MediaPlayback.js';
import { uploadPosterFrame } from './posterFrame.js';

type Props = { lessonId: string; content: Record<string, unknown>; onChange: (content: Record<string, unknown>) => void };
function TranscriptEditor({ content, onChange }: Pick<Props, 'content' | 'onChange'>) {
  const { t } = useTranslation();
  const [invalid, setInvalid] = useState(false);
  const latest = useRef({ content, onChange });
  latest.current = { content, onChange };
  const pending = useRef(0);
  useEffect(() => () => { pending.current += 1; }, []);
  const { transcript } = content as { transcript?: LongreadTranscript };
  function change(next?: LongreadTranscript) {
    pending.current += 1;
    setInvalid(false);
    latest.current.onChange({ ...latest.current.content, transcript: next });
  }
  return <details>
    <summary>{t('longreadAccessibility.transcript')}</summary>
    <label>{t('longreadAccessibility.transcriptText')}
      <textarea maxLength={MAX_LONGREAD_TRANSCRIPT_LENGTH} value={transcript?.kind === 'text' ? transcript.text : ''}
        onChange={({ target }) => change(target.value.trim() ? { kind: 'text', text: target.value } : undefined)} />
    </label>
    <label>{t('longreadAccessibility.uploadCaptions')}
      <input type="file" accept=".vtt,text/vtt" onChange={async ({ currentTarget }) => {
        const file = currentTarget.files?.[0];
        currentTarget.value = '';
        if (!file) return;
        const request = ++pending.current;
        try {
          if (!/\.vtt$/i.test(file.name) || file.size > MAX_LONGREAD_TRANSCRIPT_LENGTH * 4) throw new Error();
          const text = (await file.text()).trim();
          if (text.length > MAX_LONGREAD_TRANSCRIPT_LENGTH || !vttCueText(text)) throw new Error();
          if (request === pending.current) change({ kind: 'vtt', text });
        } catch { if (request === pending.current) setInvalid(true); }
      }} />
    </label>
    {transcript?.kind === 'vtt' && <p role="status">{t('longreadAccessibility.captionsAdded')}</p>}
    {transcript && <button className="admin-btn admin-btn--secondary" type="button" onClick={() => change()}>{t('longreadMedia.remove')}</button>}
    {invalid && <p role="alert">{t('longreadAccessibility.invalidCaptions')}</p>}
  </details>;
}
export function AudioEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  if (typeof content.caption !== 'string' || content.fileId !== null && typeof content.fileId !== 'string') return <p>{t('longread.unknownMessage')}</p>;
  return <div>
    <UploadPicker lessonId={lessonId} category="audio" afterUpload onCreated={(files) => onChange({ ...content, fileId: files[0]!.id })} />
    {typeof content.fileId === 'string' && <><FileStatus lessonId={lessonId} fileId={content.fileId} onDelete={() => onChange({ ...content, fileId: null })} /><button className="admin-btn admin-btn--secondary" type="button" onClick={() => onChange({ ...content, fileId: null })}>{t('longreadMedia.remove')}</button></>}
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={content.caption} maxLength={2000} onChange={(next) => onChange({ ...content, caption: next })} />
    <TranscriptEditor content={content} onChange={onChange} />
    {content.fileId && <LongreadMediaContext.Provider value={{ lessonId, version: null }}><MediaPlayer type="audio" content={content as LongreadAudio} /></LongreadMediaContext.Provider>}
  </div>;
}

export function VideoEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const [framing, setFraming] = useState(false), [frameFailed, setFrameFailed] = useState(false);
  const latest = useRef({ content, onChange }); latest.current = { content, onChange };
  const preview = useRef<HTMLDivElement>(null);
  if (!['file', 'url'].includes(String(content.source)) || typeof content.caption !== 'string' || typeof content.width !== 'number') return <p>{t('longread.unknownMessage')}</p>;
  const video = content as LongreadVideo;
  return <div>
    <label htmlFor={`${id}-source`}>{t('longreadMedia.source')}</label>
    <select id={`${id}-source`} value={video.source} style={{ minHeight: 44, maxWidth: '100%' }} onChange={(event) => onChange({ caption: video.caption, width: video.width, poster: video.poster, ...(video.transcript && { transcript: video.transcript }), ...(video.questions && { questions: video.questions }), ...(event.target.value === 'file' ? { source: 'file', fileId: null } : { source: 'url', url: '' }) })}>
      <option value="file">{t('longreadMedia.fileSource')}</option><option value="url">{t('longreadMedia.urlSource')}</option>
    </select>
    {video.source === 'file' ? <>
      <UploadPicker lessonId={lessonId} category="video" afterUpload onCreated={(files) => onChange({ ...content, fileId: files[0]!.id })} />
      {video.fileId && <><FileStatus lessonId={lessonId} fileId={video.fileId} onDelete={() => onChange({ ...content, fileId: null })} /><button type="button" className="admin-btn admin-btn--secondary" onClick={() => onChange({ ...content, fileId: null })}>{t('longreadMedia.remove')}</button></>}
    </> : <><label htmlFor={`${id}-url`}>{t('longreadMedia.videoUrl')}</label><input id={`${id}-url`} type="url" value={video.url} maxLength={2048} style={{ width: '100%' }} onChange={(event) => onChange({ ...content, url: event.target.value })} /><p>{t('longreadMedia.urlHelp')}</p></>}
    <details className="admin-card" style={{ marginBlock: 12 }}><summary style={{ minHeight: 44 }}>{t('longreadMedia.poster')}</summary>
      <UploadPicker lessonId={lessonId} image onCreated={(files) => onChange({ ...content, poster: { fileId: files[0]!.id } })} />
      {video.source === 'file' && video.fileId && <button type="button" className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} disabled={framing} onClick={() => {
        setFraming(true); setFrameFailed(false);
        void uploadPosterFrame(lessonId, video.fileId!).then((fileId) => latest.current.onChange({ ...latest.current.content, poster: { fileId } })).catch(() => setFrameFailed(true)).finally(() => setFraming(false));
      }}>{t(framing ? 'longreadMedia.posterFraming' : 'longreadMedia.posterFrame')}</button>}
      {frameFailed && <p role="alert">{t('longreadMedia.posterFrameFailed')}</p>}
      {!video.poster?.fileId && <p>{t('longreadMedia.posterAuto')}</p>}
      {video.poster?.fileId && <>
        <FileStatus lessonId={lessonId} fileId={video.poster.fileId} />
        <LongreadMediaContext.Provider value={{ lessonId, version: null }}><MediaImage image={{ fileId: video.poster.fileId, alt: t('longreadMedia.poster'), caption: '', width: 100, align: 'center' }} /></LongreadMediaContext.Provider>
        <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onChange({ ...content, poster: null })}>{t('longreadMedia.removePoster')}</button>
      </>}
    </details>
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={video.caption} maxLength={2000} onChange={(next) => onChange({ ...content, caption: next })} />
    <label htmlFor={`${id}-width`}>{t('longreadFiles.width')}</label><input id={`${id}-width`} type="number" min={10} max={100} value={video.width} onChange={(event) => onChange({ ...content, width: Number(event.target.value) })} />
    <TranscriptEditor content={content} onChange={onChange} />
    {/* The video is played here to read the time of a question from it, so there is nothing to show until it has a source. */}
    {(video.source === 'url' ? video.url : video.fileId) && <div ref={preview}><LongreadMediaContext.Provider value={{ lessonId, version: null }}><MediaPlayer type="video" content={video} /></LongreadMediaContext.Provider></div>}
    <VideoQuestionsEditor questions={video.questions ?? []} currentTime={() => preview.current?.querySelector('video')?.currentTime ?? 0} onChange={(questions) => onChange({ ...content, questions })} />
  </div>;
}

export function EmbedEditor({ lessonId, content, onChange }: Props) {
  const { t } = useTranslation(), id = useId();
  const [input, setInput] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState(false);
  const latest = useRef({ content, onChange }); latest.current = { content, onChange };
  if (typeof content.caption !== 'string' || typeof content.width !== 'number') return <p>{t('longread.unknownMessage')}</p>;
  const embed = content as LongreadEmbed;
  return <div>
    <label htmlFor={`${id}-input`}>{t('longreadMedia.embedInput')}</label>
    <textarea id={`${id}-input`} maxLength={8192} value={input} style={{ width: '100%' }} onChange={(event) => setInput(event.target.value)} />
    <p>{t('longreadMedia.embedHelp')}</p>
    <button type="button" className="admin-btn admin-btn--secondary" disabled={busy || !input.trim()} onClick={() => {
      setBusy(true); setError(false);
      void resolveLongreadEmbed(lessonId, input).then((source) => { latest.current.onChange({ ...latest.current.content, source }); setInput(''); }).catch(() => setError(true)).finally(() => setBusy(false));
    }}>{t(busy ? 'common.saving' : 'longreadMedia.applyEmbed')}</button>
    {error && <p role="alert">{t('longreadMedia.embedInvalid')}</p>}
    {embed.source && <button type="button" className="admin-btn admin-btn--secondary" onClick={() => onChange({ ...content, source: null })}>{t('longreadMedia.remove')}</button>}
    <RichTextField id={`${id}-caption`} label={t('longreadFiles.caption')} value={embed.caption} maxLength={2000} onChange={(next) => onChange({ ...content, caption: next })} />
    <label htmlFor={`${id}-width`}>{t('longreadFiles.width')}</label><input id={`${id}-width`} type="number" min={10} max={100} value={embed.width} onChange={(event) => onChange({ ...content, width: Number(event.target.value) })} />
    <TranscriptEditor content={content} onChange={onChange} />
    <EmbeddedVideo content={embed} />
  </div>;
}
