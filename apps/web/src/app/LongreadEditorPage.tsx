import { LongreadCollaborators } from '../features/longread-library/LongreadCollaborators.js';
import { useLongreadPresence } from '../features/longread-editor/useLongreadPresence.js';
import { TranslationsDialog } from '../features/longread-editor/TranslationsDialog.js';
import { PublishDialog } from '../features/longread-editor/PublishDialog.js';
import { PublishWarnings } from '../features/longread-editor/PublishWarnings.js';
import { sectionColorTokens } from '../features/longread-reader/SectionBlock.js';
import { ResetProgress } from '../features/longread-progress/ResetProgress.js';
import { ContinueEditor } from '../features/longread-progress/ContinueEditor.js';
import { RichTextField } from '../shared/RichTextField.js';
import { ExerciseEditor } from '../features/longread-exercises/ExerciseEditor.js';
import { publishLongread } from '../shared/api/longreads.js';
import { exerciseError } from '../features/longread-exercises/ExerciseRuntime.js';
import { AttachmentEditor, CoverEditor, ImageFields } from '../features/longread-files/FileEditors.js';
import type { LongreadPublishWarning } from '@lms/shared/longread-theme';
import { BlockAppearance } from '../features/longread-theme/BlockAppearance.js';
import { BlockSettingsFields } from '../features/longread-editor/BlockSettingsFields.js';
import type { LongreadImage } from '../shared/api/longreads.js';
import { ReaderSettings } from '../features/longread-reader/ReaderSettings.js';
import { chapterHash } from '../features/longread-reader/model.js';
import { PreviewToolbar } from '../features/longread-reader/PreviewToolbar.js';
import { usePreviewPrefs } from '../features/longread-reader/previewPrefs.js';
import { Fragment, lazy, Suspense, useEffect, useRef, useState, type CSSProperties } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AdminPageLayout } from '../shared/adminPage.js';
import { InstructorPageLayout } from '../shared/instructorLayout.js';
import { ConfirmDialog, Dialog, Menu, MoreMenu, PageState, StatusBadge, Tabs } from '../shared/ui.js';
import { getLesson } from '../shared/api/lessons.js';
import { AttachToCourseDialog } from '../features/longread-library/AttachToCourseDialog.js';
import { ShareLongreadDialog } from '../features/longread-library/LongreadExchangeDialogs.js';
import { SaveTemplateDialog } from '../features/longread-library/SaveTemplateDialog.js';
import { LongreadAssignDialog } from '../features/longread-library/LongreadAssignDialog.js';
import { detachLongread, getLongread, getLongreadDraft, listLongreadVersions, longreadTarget, renameLongread, type LongreadDraft, type LongreadInfo } from '../shared/api/longreads.js';
import { useAsyncData } from '../shared/useAsyncData.js';
import { useLongreadEditor } from '../features/longread-editor/useLongreadEditor.js';
import { AudioEditor, VideoEditor, EmbedEditor } from '../features/longread-media/MediaEditors.js';
import { MediaPlaybackProvider } from '../features/longread-media/MediaPlayback.js';
import { compositeTypes, copyBlock, editableBlock, type EditorBlock, type EditorChapter } from '../features/longread-editor/model.js';
import { RichTextEditor } from '../features/longread-editor/RichTextEditor.js';
import { BlockGallery, PageBlock } from '../features/longread-editor/BlockGallery.js';
import { EditorSort, reorder, SortableRow } from '../features/longread-editor/EditorSort.js';
import { LongreadMediaContext, MediaImage } from '../features/longread-files/Media.js';
import { ThemeFontFaces } from '../features/longread-theme/FontFaces.js';
import { readBackground, themeProps } from '../features/longread-theme/model.js';
import { CompositeBlockEditor } from '../features/longread-editor/CompositeBlocks.js';
import { VisualEditor } from '../features/longread-visual/VisualEditors.js';
import { isVisualType } from '../features/longread-visual/model.js';
import { ChapterBackground, ThemePanel } from '../features/longread-theme/ThemePanel.js';
import { useSession } from '../shared/session.js';
import '../features/longread-editor/editor.css';

function focusBlock(key: string) {
  const block = document.getElementById(`lr-block-${key}`);
  (block?.querySelector<HTMLElement>('.tiptap, textarea') ?? block?.querySelector<HTMLElement>('.lr-block-label'))?.focus();
}

const LongreadPreview = lazy(() => import('../features/longread-reader/LongreadPreview.js'));

export function LongreadEditorPage() {
  const { id = '' } = useParams();
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const instructor = pathname.startsWith('/instructor/');
  /** `/…/longreads/:id` opens the longread itself; `/…/lessons/:id/longread` opens it through a lesson of a course. */
  const entity = pathname.includes('/longreads/');
  const { state, reload } = useAsyncData(async () => {
    if (entity) {
      const [info, draft] = await Promise.all([getLongread(id), getLongreadDraft(longreadTarget(id))]);
      const first = info.placements[0];
      return { title: info.title, draft, info, target: longreadTarget(id), back: first ? `${instructor ? '/instructor/courses' : '/admin/courses'}/${first.courseId}${instructor ? '/edit' : ''}` : instructor ? '/instructor/courses' : '/admin/courses' };
    }
    const [lesson, draft] = await Promise.all([getLesson(id), getLongreadDraft(id)]);
    return { title: lesson.title, draft, info: null as LongreadInfo | null, target: id, back: instructor ? `/instructor/courses/${lesson.courseId}/edit` : `/admin/courses/${lesson.courseId}` };
  }, [id, entity], { error: t('longread.loadError'), notFound: t('longread.notFound'), unauthenticated: t('longread.forbidden') });
  const body = state.status === 'loaded'
    ? <Editor key={`${id}-${state.data.draft.revision}`} initial={state.data.draft} title={state.data.title} target={state.data.target} info={state.data.info} base={instructor ? '/instructor' : '/admin'} back={state.data.back} reload={() => void reload()} />
    : <PageState variant={state.status === 'loading' ? 'loading' : 'error'} message={state.status === 'loading' ? t('longread.loading') : state.message} action={state.status !== 'loading' && <button type="button" onClick={() => void reload()}>{t('longread.retry')}</button>} />;
  return instructor ? <InstructorPageLayout>{body}</InstructorPageLayout> : <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.sidebarLabel')} navItems={entity ? [] : [{ label: t('admin.lessons.title'), href: '/admin/lessons', isCurrent: true }]}>{body}</AdminPageLayout>;
}

function Editor({ initial, title, target, info: initialInfo, base, back, reload }: { initial: LongreadDraft; title: string; target: string; info: LongreadInfo | null; base: string; back: string; reload: () => void }) {
  const { t } = useTranslation();
  /** PR 551: the places are changed here (use in a course, take out of one); the answer replaces them without reloading the editor and its unsaved text. */
  const [info, setInfo] = useState(initialInfo);
  const [collaborating, setCollaborating] = useState(false);
  const [attaching, setAttaching] = useState(false);
  const [assigning, setAssigning] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [detaching, setDetaching] = useState<LongreadInfo['placements'][number] | null>(null);
  const [placeError, setPlaceError] = useState(false);
  const [questionBusy, setQuestionBusy] = useState(false);
  const editor = useLongreadEditor(initial, questionBusy, target);
  const presence = useLongreadPresence(initial.longreadId, editor.refresh);
  /** Files, images and exercises hang on the longread itself (or on its lesson when it is opened through a course), so they work without a course. */
  const lessonId = target, { currentUser } = useSession(), isAdmin = currentUser?.roles.includes('admin') ?? false;
  const exchangeId = currentUser && currentUser.id === (info?.createdBy ?? initial.createdBy) ? initial.longreadId : null;
  const [publishing, setPublishing] = useState(false), [publishMessage, setPublishMessage] = useState('');
  const { chapters } = editor.document;
  /** PR 587: an address with `?preview=<chapter id>` opens the editor with that chapter's preview, for a colleague who may edit it. */
  const { search, pathname: editorPath } = useLocation();
  const wantedPreview = new URLSearchParams(search).get('preview');
  const wantedChapter = wantedPreview ? chapters.find((item) => item.key === wantedPreview) : undefined;
  const [chapterKey, setChapterKey] = useState((wantedChapter ?? chapters[0]!).key);
  const chapter = chapters.find((item) => item.key === chapterKey) ?? chapters[0]!;
  const [blockKey, setBlockKey] = useState<string | null>(chapter.blocks[0]?.key ?? null);
  const chapterLock = presence.lock('chapter', editor.serverId(chapter.key));
  const blockLock = (key: string) => presence.lock('block', editor.serverId(key));
  const selected = chapter.blocks.find((block) => block.key === blockKey);
  const [translationsOpen, setTranslationsOpen] = useState(false);
  const [incompleteLanguages, setIncompleteLanguages] = useState<NonNullable<Awaited<ReturnType<typeof publishLongread>>['incompleteLanguages']>>([]);
  const [settingsOpen, setSettingsOpen] = useState(false), [settingsTab, setSettingsTab] = useState<'reading' | 'look'>('reading');
  const [publishOpen, setPublishOpen] = useState(false), [usedOpen, setUsedOpen] = useState(false);
  const navigate = useNavigate();
  const [device, setDevice] = useState<'desktop' | 'tablet' | 'phone'>('desktop'), [versionNumber, setVersionNumber] = useState<number | null>(null);
  const [name, setName] = useState(title), [nameError, setNameError] = useState(false), [resetOpen, setResetOpen] = useState(false);
  const loadVersion = () => { void listLongreadVersions(target).then((result) => setVersionNumber(result.versions[0]?.number ?? 0)).catch(() => undefined); };
  useEffect(loadVersion, [target]);
  const [blockPanelOpen, setBlockPanelOpen] = useState(false);
  const blockPanelVisible = blockPanelOpen && !!selected && !blockLock(selected.key) && !settingsOpen;
  const blockPanelClose = useRef<HTMLButtonElement>(null);
  const [publishWarnings, setPublishWarnings] = useState<LongreadPublishWarning[]>([]);
  useEffect(() => {
    if (!blockPanelVisible) return;
    blockPanelClose.current?.focus({ preventScroll: true });
    if (window.matchMedia('(width < 760px)').matches) {
      const block = document.getElementById(`lr-block-${blockKey}`);
      const sheetTop = blockPanelClose.current?.getBoundingClientRect().top ?? 0;
      const bounds = block?.getBoundingClientRect();
      if (bounds && (bounds.bottom > sheetTop || bounds.top < 0)) block?.scrollIntoView({ block: 'start' });
    }
  }, [blockPanelVisible, blockKey]);
  const [gallery, setGallery] = useState<{ chapter: string; before: string | null } | null>(null);
  const blockCount = chapters.reduce((sum, item) => sum + item.blocks.length, 0);
  const available = Math.min(1000 - chapter.blocks.length, 5000 - blockCount);
  const settings = editor.document.settings ?? initial.settings;
  const look = themeProps(settings.theme);
  const background = readBackground(chapter.background);
  const [remove, setRemove] = useState<{ chapter: string; block?: string } | null>(null);
  const [recovery, setRecovery] = useState<string | null>(null);
  const [preview, setPreview] = useState(() => Boolean(wantedChapter));
  const previewPrefs = usePreviewPrefs();
  const [checkConditions, setCheckConditions] = useState(false);
  const previewClose = useRef<HTMLButtonElement>(null);
  const [copied, setCopied] = useState(false);
  const [linkFeedback, setLinkFeedback] = useState<{ chapterKey: string; copied: boolean }>();
  const chapterInput = useRef<HTMLInputElement>(null), recoveryInput = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (!editor.dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const guard = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (link && !link.getAttribute('href')?.startsWith('#') && !window.confirm(t('longread.unsavedLeave'))) { event.preventDefault(); event.stopPropagation(); }
    };
    window.addEventListener('beforeunload', warn); document.addEventListener('click', guard, true);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', guard, true); };
  }, [editor.dirty, t]);
  function updateChapter(update: (value: EditorChapter) => EditorChapter) {
    editor.change((doc) => ({ chapters: doc.chapters.map((item) => item.key === chapter.key ? update(item) : item) }));
  }
  function updateBlock(key: string, update: (value: EditorBlock) => EditorBlock) {
    if (blockLock(key)) return;
    presence.edit('block', editor.serverId(key));
    updateChapter((item) => ({ ...item, blocks: item.blocks.map((block) => block.key === key ? update(block) : block) }));
  }
  function selectBlock(key: string, openPanel = false) {
    if (blockLock(key)) return;
    presence.edit('block', editor.serverId(key));
    setBlockKey(key);
    setSettingsOpen(false);
    setBlockPanelOpen(openPanel || inPanel(chapter.blocks.find((block) => block.key === key)?.type ?? ''));
  }
  function closeBlockPanel() {
    setBlockPanelOpen(false);
    if (selected) document.getElementById(`lr-select-${selected.key}`)?.focus();
  }
  function moveChapter(key: string, destination: number | string) { if (presence.lock('chapter', editor.serverId(key))) return; editor.change((doc) => ({ chapters: reorder(doc.chapters, key, destination) })); }
  function moveBlock(key: string, destination: number | string) { if (blockLock(key)) return; updateChapter((item) => ({ ...item, blocks: reorder(item.blocks, key, destination) })); }
  function openGallery(index: number) {
    if (available > 0) setGallery({ chapter: chapter.key, before: chapter.blocks[index]?.key ?? null });
  }
  function insertBlocks(blocks: EditorBlock[]) {
    if (!gallery || gallery.chapter !== chapter.key || available < blocks.length) return false;
    const before = gallery.before;
    updateChapter((item) => {
      const index = before === null ? item.blocks.length : item.blocks.findIndex((entry) => entry.key === before);
      if (index === -1) return item;
      return { ...item, blocks: [...item.blocks.slice(0, index), ...blocks, ...item.blocks.slice(index)] };
    });
    return true;
  }
  function insertTemplate(blocks: EditorBlock[]) {
    if (!insertBlocks(blocks)) return;
    selectBlock(blocks[0]!.key, false);
    setGallery(null);
  }
  function insertFromGallery(block: EditorBlock) {
    if (!insertBlocks([block])) return;
    selectBlock(block.key, ['image', 'heading', 'quote', 'note', 'code'].includes(block.type) || inPanel(block.type));
    setGallery(null);
    if (block.type !== 'image') requestAnimationFrame(() => requestAnimationFrame(() => focusBlock(block.key)));
  }
  /** PR 639: blocks whose editor is a form (tasks, media, lists of items) are edited in the panel; the page shows what the reader will see. */
  const inPanel = (type: string) => ['continue', 'exercise', 'audio', 'video', 'embed', 'attachments'].includes(type) || isVisualType(type);
  function panelEditor(block: EditorBlock) {
    const change = (content: Record<string, unknown>) => updateBlock(block.key, (item) => ({ ...item, content }));
    if (!editableBlock(block)) return null;
    if (block.type === 'continue') return <ContinueEditor content={block.content} onChange={change} />;
    if (block.type === 'exercise') return <ExerciseEditor key={block.key} lessonId={lessonId} content={block.content} onChange={change} ready={!editor.dirty && editor.status === 'saved' && !questionBusy && !publishing} revision={editor.revision} adoptRevision={editor.adoptRevision} onBusy={setQuestionBusy} />;
    if (block.type === 'audio') return <AudioEditor lessonId={lessonId} content={block.content} onChange={change} />;
    if (block.type === 'video') return <VideoEditor lessonId={lessonId} content={block.content} onChange={change} />;
    if (block.type === 'embed') return <EmbedEditor lessonId={target} content={block.content} onChange={change} />;
    if (block.type === 'attachments') return <AttachmentEditor lessonId={lessonId} files={block.content.files as { fileId: string; label?: string }[]} onChange={(update) => updateBlock(block.key, (item) => ({ ...item, content: { files: update(item.content.files as { fileId: string; label?: string }[]) } }))} />;
    if (isVisualType(block.type)) return <VisualEditor lessonId={lessonId} target={target} type={block.type} content={block.content} onChange={change} />;
    return null;
  }
  const action = (label: string, click: () => void, disabled = false, primary = false) => <button className={`admin-btn admin-btn--${primary ? 'primary' : 'secondary'}`} type="button" disabled={disabled} onClick={click}>{label}</button>;
  const menuAction = (label: string, click: () => void, disabled = false) => <button className="ds-menu__item" role="menuitem" type="button" disabled={disabled} onClick={click}>{label}</button>;
  const gap = (index: number) => <div className="lr-gap"><button type="button" className="ds-button ds-button--text ds-button--icon"
    aria-label={t('longreadCanvas.insertAt', { number: index + 1 })} aria-haspopup="dialog" aria-keyshortcuts="/" title={t('longread.addBlock')}
    disabled={available < 1} onClick={() => openGallery(index)} onKeyDown={(event) => {
      if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey) { event.preventDefault(); openGallery(index); }
    }}>+</button></div>;
  const label = (block: EditorBlock) => block.title || (editableBlock(block) ? t(`longread.types.${block.type}`) : t('longread.unknown'));
  const chapterIndex = chapters.findIndex((item) => item.key === chapter.key);
  const canDuplicate = chapters.length < 200 && blockCount + chapter.blocks.length <= 5000;
  function duplicateChapter() {
    const next = { ...chapter, key: crypto.randomUUID(), title: t('longread.copyName', { name: chapter.title }).slice(0, 200), blocks: chapter.blocks.map(copyBlock) };
    editor.change((doc) => ({ chapters: [...doc.chapters.slice(0, chapterIndex + 1), next, ...doc.chapters.slice(chapterIndex + 1)] })); setChapterKey(next.key); setBlockKey(next.blocks[0]?.key ?? null);
  }
  function toggleChapterHidden() { presence.edit('chapter', editor.serverId(chapter.key)); updateChapter((item) => ({ ...item, hidden: !item.hidden })); }
  const anchor = chapter.hidden ? undefined : editor.chapterAnchor(chapter.key);
  async function copyChapterLink(chapterAnchor: string) {
    const path = info ? `/learn/longreads/${encodeURIComponent(info.id)}` : `/learn/lessons/${encodeURIComponent(target)}`;
    const url = new URL(`${path}${chapterHash(chapterAnchor)}`, window.location.origin);
    try {
      await navigator.clipboard.writeText(url.href);
      setLinkFeedback({ chapterKey: chapter.key, copied: true });
    } catch {
      setLinkFeedback({ chapterKey: chapter.key, copied: false });
    }
  }
  function publishNow() {
    if (publishing) return;
    setPublishing(true); setPublishMessage(''); setPublishWarnings([]); setIncompleteLanguages([]);
    void publishLongread(target, editor.revision()).then((result) => {
      setPublishMessage(t('longreadExercises.published', { version: result.version }));
      setVersionNumber(result.version);
      setPublishWarnings(result.warnings ?? []);
      setIncompleteLanguages(result.incompleteLanguages ?? []);
    }).catch((cause) => setPublishMessage(t(exerciseError(cause)))).finally(() => { setPublishing(false); setPublishOpen(false); });
  }
  const saved = !editor.dirty && editor.status === 'saved';
  return <MediaPlaybackProvider><LongreadMediaContext.Provider value={{ lessonId, version: null }}><div className="lr-editor" style={sectionColorTokens} onKeyDownCapture={(event) => {
    if (event.target instanceof Element && event.target.closest('dialog[open]')) return;
    if (event.key === 'Escape' && blockPanelVisible && !event.defaultPrevented) {
      closeBlockPanel();
      return;
    }
    if ((event.ctrlKey || event.metaKey) && !event.altKey && (event.key.toLowerCase() === 'z' || event.key.toLowerCase() === 'y')) {
      event.preventDefault(); if (event.shiftKey || event.key.toLowerCase() === 'y') editor.redo(); else editor.undo();
    }
  }}>
    <header className="lr-header">
      <Link className="admin-btn admin-btn--secondary" to={info ? `${base}/longreads` : back}>← {t(info ? 'longreadPanel.library' : 'longread.back')}</Link>
      <h1 className="lr-title">{info && exchangeId
        ? <input aria-label={t('longreadPanel.titleLabel')} aria-invalid={nameError || !name.trim()} maxLength={200} value={name} onChange={(event) => { setName(event.target.value); setNameError(false); }}
          onBlur={() => { const next = name.trim(); if (!next) { setName(info.title); return; } if (next !== info.title) void renameLongread(info.id, next).then((renamed) => { setInfo({ ...info, title: renamed.title }); setName(renamed.title); }).catch(() => setNameError(true)); }} />
        : title}</h1>
      <StatusBadge tone="neutral">{versionNumber ? t('longreadPanel.draftVersion', { version: versionNumber }) : t('longreadPanel.draft')}</StatusBadge>
      <span className="lr-save-status" role="status" aria-live="polite"><StatusBadge tone={editor.status === 'saved' ? 'success' : editor.status === 'error' || editor.status === 'conflict' || editor.status === 'invalid' ? 'danger' : 'neutral'}>{t(`longread.states.${editor.status}`)}</StatusBadge></span>
      <button className="ds-button ds-button--text ds-button--icon" type="button" aria-label={t('longread.undo')} title={t('longread.undo')} disabled={!editor.canUndo} onClick={editor.undo}>↶</button>
      <button className="ds-button ds-button--text ds-button--icon" type="button" aria-label={t('longread.redo')} title={t('longread.redo')} disabled={!editor.canRedo} onClick={editor.redo}>↷</button>
      {editor.status === 'error' && action(t('longread.retry'), editor.retry)}
      <div className="lr-device" role="group" aria-label={t('longreadPanel.deviceLabel')}>
        {(['desktop', 'tablet', 'phone'] as const).map((item) => <button key={item} type="button" className="admin-btn admin-btn--secondary" aria-pressed={device === item} onClick={() => setDevice(item)}>{t(`longreadPanel.device.${item}`)}</button>)}
      </div>
      {action(t('longreadReader.preview'), () => setPreview(true), editor.dirty || editor.status !== 'saved' || chapter.hidden)}
      <Menu label={<>{t('longreadPanel.more')} ▾</>} ariaLabel={t('longreadPanel.moreLabel')} align="end" buttonClassName="admin-btn admin-btn--secondary">
        {menuAction(t('longreadTranslations.title'), () => setTranslationsOpen(true), !saved)}
        {info && menuAction(t('admin.longreadAssign.open'), () => setAssigning(true))}
        {info && menuAction(t('longreadCollaboration.title'), () => setCollaborating(true))}
        {exchangeId && menuAction(t('longreadExchange.share'), () => setSharing(true), !saved)}
        {initial.longreadId && menuAction(t('longreadTemplates.saveTitle'), () => setSavingTemplate(true), !saved)}
        {info && menuAction(t('longreadPanel.usedIn'), () => setUsedOpen(true))}
        {info && menuAction(t('longreadAnalytics.open'), () => navigate(`${base}/longreads/${info.id}/analytics`))}
        {info && base === '/admin' && menuAction(t('longreadPanel.resetProgress'), () => setResetOpen(true))}
      </Menu>
      {action(t(publishing ? 'longreadExercises.sending' : 'longreadExercises.publish'), () => { if (!publishing) setPublishOpen(true); }, publishing || questionBusy || editor.dirty || editor.status !== 'saved', true)}
    </header>
    {translationsOpen && <TranslationsDialog chapters={chapters.filter((item) => !item.hidden).flatMap((item) => {
      const anchor = editor.chapterAnchor(item.key);
      return anchor ? [{ ...item, anchor, blocks: item.blocks.map((block) => ({ ...block, id: editor.serverId(block.key) })) }] : [];
    })} cover={settings.cover} value={settings.translations} onChange={(translations) => editor.change((doc) => ({
      ...doc, settings: { ...(doc.settings ?? initial.settings), translations },
    }))} onClose={() => setTranslationsOpen(false)} />}
    <PublishDialog open={publishOpen} target={target} busy={publishing} onCancel={() => setPublishOpen(false)} onConfirm={publishNow} />
    {savingTemplate && initial.longreadId && <SaveTemplateDialog longreadId={initial.longreadId} defaultName={title} onClose={() => setSavingTemplate(false)} />}
    {sharing && exchangeId && <ShareLongreadDialog longreadId={exchangeId} onClose={() => setSharing(false)} />}
    <div role="status">
      {publishMessage && <p>{publishMessage}</p>}
      {incompleteLanguages.length > 0 && <ul>{incompleteLanguages.map(({ language, missing }) => <li key={language}>
        {t('longreadTranslations.incomplete', { language: t(`longreadTranslations.languages.${language}`), count: missing })}
      </li>)}</ul>}
      {publishWarnings.length > 0 && <h2>{t('longreadAccessibility.publicationWarnings')}</h2>}
      <PublishWarnings warnings={publishWarnings} />
    </div>
    {info ? <Dialog open={usedOpen} onClose={() => setUsedOpen(false)} labelledBy="lr-used-title" style={{ width: 'min(640px, calc(100vw - 32px))' }}>
      {usedOpen && <>
        <h2 id="lr-used-title">{t('longreadPanel.usedIn')}</h2>
        {info.placements.length
          ? <ul>{info.placements.map((place) => <li key={place.id}><Link to={`${base}/courses/${place.courseId}${base === '/instructor' ? '/edit' : ''}`}>{place.courseTitle}</Link>{place.status === 'draft' ? ` · ${t('longread.usedInDraftBadge')}` : ''} <button className="admin-btn admin-btn--secondary" type="button" onClick={() => { setPlaceError(false); setDetaching(place); }}>{t('admin.longreadList.detach', 'Take out of the course')}</button></li>)}</ul>
          : <p>{t('longread.usedInNone')}</p>}
        {info.otherCourses > 0 && <p>{t('longread.usedInOthers', { count: info.otherCourses })}</p>}
        <p>{t('longread.usedInWarning')}</p>
        {placeError && <p className="admin-form__error" role="alert">{t('admin.longreadList.detachError', 'Unable to take the longread out of the course.')}</p>}
        <div className="ds-dialog__actions">
          {action(t('admin.longreadList.attach', 'Use in course'), () => setAttaching(true))}
          {action(t('longreadPanel.close'), () => setUsedOpen(false))}
        </div>
      </>}
    </Dialog> : initial.longreadId ? <p><Link to={`${base}/longreads/${initial.longreadId}`}>{t('longread.openLongread')}</Link></p> : null}
    {info && base === '/admin' && <Dialog open={resetOpen} onClose={() => setResetOpen(false)} labelledBy="lr-reset-title" style={{ width: 'min(640px, calc(100vw - 32px))' }}>{resetOpen && <><ResetProgress info={info} />{action(t('longreadPanel.close'), () => setResetOpen(false))}</>}</Dialog>}
    {info && collaborating && <LongreadCollaborators id={info.id} onClose={() => setCollaborating(false)} />}
    {info && <LongreadAssignDialog longread={assigning ? { id: info.id, title: info.title } : null} onClose={() => setAssigning(false)} canManageAccess={isAdmin} />}
    {info && <AttachToCourseDialog longread={attaching ? { id: info.id, title: info.title } : null} usedCourseIds={info.placements.map((place) => place.courseId)} onClose={() => setAttaching(false)} onAttached={() => { setAttaching(false); void getLongread(info.id).then(setInfo).catch(() => setPlaceError(true)); }} />}
    {info && <ConfirmDialog open={detaching !== null} title={t('admin.longreadList.detachTitle', 'Take the longread out of the course?')} message={t('admin.longreadList.detachMessage', { course: detaching?.courseTitle ?? '' })} confirmLabel={t('admin.longreadList.detach', 'Take out of the course')} cancelLabel={t('longread.cancel')} danger onCancel={() => setDetaching(null)} onConfirm={() => {
      const place = detaching; setDetaching(null);
      if (place) void detachLongread(info.id, place.id).then(setInfo).catch(() => setPlaceError(true));
    }} />}
    {(editor.status === 'error' || editor.status === 'conflict' || editor.status === 'invalid') && <section className="lr-warning" role="alert">
      <p>{t(`longread.messages.${editor.status}`)}</p>
      {editor.status === 'conflict' && action(t('longread.reload'), () => { if (window.confirm(t('longread.discard'))) reload(); })}
      {action(t('longread.copyEdits'), () => { setRecovery(editor.recovery()); setCopied(false); })}
    </section>}
    <Dialog open={preview} onClose={() => setPreview(false)} labelledBy="longread-preview-title" className="admin-preview-overlay" initialFocusRef={previewClose}>
      {preview && <div style={{ maxWidth: 1400, marginInline: 'auto' }}>
        <header className="lr-preview-toolbar">
          <h2 id="longread-preview-title"><span className="ui-visually-hidden">{t('longreadReader.preview')} · </span>{title}</h2>
          <PreviewToolbar device={previewPrefs.device} theme={previewPrefs.theme} onDevice={previewPrefs.setDevice} onTheme={previewPrefs.setTheme} check={checkConditions} onCheck={setCheckConditions}
            address={editor.serverId(chapter.key) ? `${window.location.origin}${editorPath}?preview=${encodeURIComponent(editor.serverId(chapter.key)!)}` : null} />
          <button className="admin-btn admin-btn--secondary" type="button" ref={previewClose}
            onClick={() => setPreview(false)}>{t('longreadReader.backToEditor')}</button>
        </header>
        <Suspense fallback={<PageState variant="loading" message={t('longreadReader.loading')} />}>
          <LongreadPreview check={checkConditions} device={previewPrefs.device} theme={previewPrefs.theme} target={target} chapterId={editor.serverId(chapter.key)} />
        </Suspense>
      </div>}
    </Dialog>
    <div className="lr-layout">
      <nav className="lr-chapter-nav" aria-label={t('longread.chapters')}>
        <h2>{t('longread.chapters')}</h2>
        <EditorSort items={chapters} onMove={moveChapter}>
          <ol className="lr-chapters">{chapters.map((item, index) => <SortableRow as="li" key={item.key} itemKey={item.key} className="lr-chapter-row"
            label={t('longreadCanvas.dragChapter', { name: item.title || t('longread.untitled') })} onMove={moveChapter}>{(handle) => <>
            <button className="ds-button ds-button--text lr-chapter-link" type="button"
              aria-current={item.key === chapter.key ? 'true' : undefined} title={item.title || t('longread.untitled')}
              onClick={() => { presence.clear(); setChapterKey(item.key); setBlockKey(item.blocks[0]?.key ?? null); }}>
              <span>{index + 1}. {item.title || t('longread.untitled')}{item.hidden ? ` · ${t('longread.hidden')}` : ''}</span>
            </button>
            {presence.lock('chapter', editor.serverId(item.key)) && <StatusBadge>{t('longreadCollaboration.editing', { name: presence.lock('chapter', editor.serverId(item.key))?.name })}</StatusBadge>}
            {handle}
          </>}</SortableRow>)}</ol>
        </EditorSort>
        {action(t('longread.addChapter'), () => {
          const next: EditorChapter = { key: crypto.randomUUID(), title: t('longread.newChapter', { number: chapters.length + 1 }), hidden: false, blocks: [] };
          editor.change((doc) => ({ chapters: [...doc.chapters, next] })); setChapterKey(next.key); setBlockKey(null);
        }, chapters.length >= 200)}
        <div className="lr-chapter-tools">
          {action(t('longreadPanel.chapterCopy'), duplicateChapter, !canDuplicate || !!chapterLock)}
          {action(t(chapter.hidden ? 'longread.show' : 'longread.hide'), toggleChapterHidden, !!chapterLock)}
          <button className="admin-btn admin-btn--danger" type="button" disabled={chapters.length === 1 || !!chapterLock} onClick={() => setRemove({ chapter: chapter.key })}>{t('longread.delete')}</button>
        </div>
        <p className="lr-chapter-hint">{t('longreadPanel.orderHint')}</p>
      </nav>
      <section className={`lr-canvas longread-reader ${look?.className ?? ''}`} data-device={device} style={look?.style} aria-label={t('longread.workspace')} dir={settings.direction}>
        <ThemeFontFaces theme={settings.theme} />
        <div className="lr-chapter-banner">
        <p className="lr-chapter-eyebrow">{t('longreadPanel.chapterOf', { number: chapterIndex + 1, total: chapters.length })}</p>
        <div className="lr-chapter-heading">
          <input id="lr-chapter-title" aria-label={t('longread.chapterTitle')} ref={chapterInput} value={chapter.title} maxLength={200}
            readOnly={!!chapterLock} onFocus={() => { if (!chapterLock) presence.edit('chapter', editor.serverId(chapter.key)); }}
            aria-invalid={!chapter.title.trim()} onChange={(event) => { presence.edit('chapter', editor.serverId(chapter.key)); updateChapter((item) => ({ ...item, title: event.target.value })); }} />
          {!chapterLock && <MoreMenu label={t('longread.chapterActions')}>
            {menuAction(t('longread.rename'), () => requestAnimationFrame(() => requestAnimationFrame(() => chapterInput.current?.focus())))}
            {menuAction(t('longread.up'), () => moveChapter(chapter.key, -1), chapterIndex === 0)}
            {menuAction(t('longread.down'), () => moveChapter(chapter.key, 1), chapterIndex === chapters.length - 1)}
            {menuAction(t(chapter.hidden ? 'longread.show' : 'longread.hide'), toggleChapterHidden)}
            {menuAction(t('longread.duplicate'), duplicateChapter, !canDuplicate)}
            {menuAction(t('longreadReader.copyChapterLink'), () => { if (anchor) void copyChapterLink(anchor); }, !anchor)}
            {menuAction(t('longread.delete'), () => setRemove({ chapter: chapter.key }), chapters.length === 1)}
          </MoreMenu>}
        </div>
        </div>
        {linkFeedback?.chapterKey === chapter.key && <p role="status">{t(linkFeedback.copied ? 'longreadReader.chapterLinkCopied' : 'longreadReader.chapterLinkError')}</p>}
        {chapter.cover?.fileId && <MediaImage image={chapter.cover} />}
        <div className={background ? 'lr-bg' : undefined} style={background ? { '--lr-bg': background } as CSSProperties : undefined}>
        {!chapter.blocks.length && <p>{t('longread.empty')}</p>}
        <EditorSort items={chapter.blocks} onMove={moveBlock}>
        {chapter.blocks.map((block, index) => <Fragment key={block.key}>
          {gap(index)}
          <SortableRow as="article" itemKey={block.key} className={`lr-block${block.key === blockKey ? ' lr-selected' : ''}`}
            label={`${index + 1}. ${label(block)}`} dragLabel={t('longreadCanvas.dragBlock', { name: label(block) })} onMove={moveBlock}>{(handle) => <div id={`lr-block-${block.key}`} onFocusCapture={() => { if (!blockLock(block.key) && block.key === blockKey) presence.edit('block', editor.serverId(block.key)); }}>
            <div className="lr-block-actions">
              {blockLock(block.key) && <StatusBadge>{t('longreadCollaboration.editing', { name: blockLock(block.key)?.name })}</StatusBadge>}
              {!blockLock(block.key) && <>
              {handle}
              <button className="ds-button ds-button--text lr-block-label" type="button" id={`lr-select-${block.key}`} aria-pressed={block.key === blockKey}
                aria-expanded={blockPanelVisible && block.key === blockKey} aria-controls="lr-block-settings"
                onClick={() => selectBlock(block.key, true)}>{index + 1}. {label(block)}</button>
              {block.hidden && <StatusBadge>{t('longread.hidden')}</StatusBadge>}
              <MoreMenu label={t('longreadCanvas.blockActions', { name: label(block) })}>
                {menuAction(t('longread.properties'), () => selectBlock(block.key, true))}
                {menuAction(t('longread.up'), () => moveBlock(block.key, -1), index === 0)}
                {menuAction(t('longread.down'), () => moveBlock(block.key, 1), index === chapter.blocks.length - 1)}
                {menuAction(t(block.hidden ? 'longread.show' : 'longread.hide'), () => updateBlock(block.key, (item) => ({ ...item, hidden: !item.hidden })))}
                {menuAction(t('longread.duplicate'), () => {
                  const copy = copyBlock(block);
                  updateChapter((item) => {
                    const position = item.blocks.findIndex((entry) => entry.key === block.key) + 1;
                    return { ...item, blocks: [...item.blocks.slice(0, position), copy, ...item.blocks.slice(position)] };
                  });
                  setBlockKey(copy.key);
                }, available < 1)}
                {menuAction(t('longread.delete'), () => setRemove({ chapter: chapter.key, block: block.key }))}
              </MoreMenu>
              </>}
            </div>
            <BlockAppearance settings={block.key === blockKey || !editableBlock(block) ? block.settings : undefined}>
            {!editableBlock(block) ? <p>{t('longread.unknownMessage')}</p>
            : block.key !== blockKey || blockLock(block.key) || inPanel(block.type) ? <div className="lr-block-reading">
              <div inert={!['paragraph', 'heading', 'list', 'quote', 'note', 'divider', 'table'].includes(block.type)}><PageBlock block={block} t={t} /></div>
              {!blockLock(block.key) && <button className="lr-edit-hit" type="button" tabIndex={-1} aria-hidden="true" onClick={() => {
                selectBlock(block.key);
                if (!inPanel(block.type)) requestAnimationFrame(() => focusBlock(block.key));
              }} />}
              {block.key === blockKey && inPanel(block.type) && <small className="lr-block-hint">{t('longreadPanel.settingsAside')}</small>}
            </div>
            : block.type === 'image' ? <MediaImage image={{ ...block.content as unknown as LongreadImage, align: block.settings?.align ?? (block.content.align as LongreadImage['align']) }} />
            : block.type === 'divider' ? <hr />
            : block.type === 'code' ? <>
              <label htmlFor={`code-${block.key}`}>{t('longread.codeText')}</label>
              <textarea id={`code-${block.key}`} className="lr-code" value={String(block.content.code ?? '')} maxLength={50_000} spellCheck={false} onFocus={() => setBlockKey(block.key)} onChange={(event) => updateBlock(block.key, (item) => ({ ...item, content: { ...item.content, code: event.target.value } }))} />
              {action(t('longread.copyCode'), () => { (document.getElementById(`code-${block.key}`) as HTMLTextAreaElement | null)?.select(); void navigator.clipboard?.writeText(String(block.content.code ?? '')).catch(() => {}); })}
            </>
            : compositeTypes.includes(block.type) ? <CompositeBlockEditor block={block} lessonId={lessonId} t={t} onChange={(content) => updateBlock(block.key, (item) => ({ ...item, content }))}
              onConvert={(type, content) => updateBlock(block.key, (item) => ({ ...item, type, content }))} />
            : <RichTextEditor key={`${block.key}-${Boolean(block.content.ordered)}`} block={block} t={t}
              onSlash={available > 0 ? () => openGallery(index + 1) : undefined}
              onChange={(content) => updateBlock(block.key, (item) => ({ ...item, content }))} />}
            </BlockAppearance>
          </div>}</SortableRow>
        </Fragment>)}
        </EditorSort>
        {gap(chapter.blocks.length)}
        </div>
      </section>
      <div className="lr-inspector" id="lr-inspector-panel" data-idle={!settingsOpen && !blockPanelVisible ? '' : undefined}>
        <Tabs label={t('longreadPanel.tabsLabel')} idPrefix="lr-inspector" value={settingsOpen ? settingsTab : 'block'} onChange={(key) => {
          if (key === 'block') { if (selected && !blockLock(selected.key)) { setSettingsOpen(false); setBlockPanelOpen(true); } return; }
          setBlockPanelOpen(false); setSettingsTab(key as 'reading' | 'look'); setSettingsOpen(true);
        }} tabs={[{ key: 'block', label: t('longreadPanel.block'), disabled: !selected || !!blockLock(selected.key) }, { key: 'reading', label: t('longreadPanel.reading') }, { key: 'look', label: t('longreadPanel.look') }]} />
        <aside id="lr-settings" hidden={!settingsOpen} aria-label={t('longreadReader.settings')}>
          <div hidden={settingsTab !== 'reading'}>
          <div inert={!!chapterLock} onFocusCapture={() => presence.edit('chapter', editor.serverId(chapter.key))}>
            <h3>{t('longreadPanel.thisChapter')}</h3>
            <label htmlFor="lr-chapter-name">{t('longreadPanel.chapterName')}</label>
            <input id="lr-chapter-name" maxLength={200} value={chapter.title} aria-invalid={!chapter.title.trim()} onChange={(event) => updateChapter((item) => ({ ...item, title: event.target.value }))} />
            <label><input type="checkbox" checked={chapter.hidden} onChange={(event) => updateChapter((item) => ({ ...item, hidden: event.target.checked }))} /> {t('longreadPanel.hideChapter')}</label>
          </div>
          <ReaderSettings inline target={target} settings={editor.document.settings ?? initial.settings} onChange={(patch) => editor.change((doc) => ({ ...doc, settings: { ...(doc.settings ?? initial.settings), ...patch } }))} />
          <CoverEditor lessonId={lessonId} label={t('longreadFiles.documentCover')} value={editor.document.settings?.cover} onChange={(cover) => editor.change((doc) => ({ ...doc, settings: { ...(doc.settings ?? initial.settings), cover } }))} />
          </div>
          <div hidden={settingsTab !== 'look'}>
          <ThemePanel lessonId={lessonId} theme={editor.document.settings?.theme} canSetDefault={isAdmin} onChange={(theme) => editor.change((doc) => ({ ...doc, settings: { ...(doc.settings ?? initial.settings), theme } }))} />
          <div inert={!!chapterLock} onFocusCapture={() => presence.edit('chapter', editor.serverId(chapter.key))}>
          <CoverEditor lessonId={lessonId} label={t('longreadFiles.chapterCover')} value={chapter.cover} onChange={(cover) => updateChapter((item) => ({ ...item, cover }))} />
          <ChapterBackground value={chapter.background} onChange={(background) => updateChapter((item) => ({ ...item, background }))} />
          </div>
          </div>
        </aside>
        <section className="lr-empty-panel" hidden={settingsOpen || blockPanelVisible} aria-labelledby="lr-empty-title">
          <h2 id="lr-empty-title">{t('longreadPanel.noBlock')}</h2>
          <p>{t('longreadPanel.noBlockHint')}</p>
          <button type="button" className="admin-btn admin-btn--secondary" disabled={available < 1} onClick={() => openGallery(chapter.blocks.length)}>{t('longreadPanel.addBlock')}</button>
        </section>
        <aside className="lr-block-settings" id="lr-block-settings" hidden={!blockPanelVisible} aria-labelledby="lr-block-settings-title">
          <div className="lr-block-settings-heading">
            <h2 id="lr-block-settings-title">{t('longread.properties')}</h2>
            <button ref={blockPanelClose} type="button" className="ds-button ds-button--text ds-button--icon" aria-label={t('longread.close')} onClick={closeBlockPanel}>×</button>
          </div>
        {blockPanelVisible && selected && <>
          {inPanel(selected.type) ? <section aria-label={t(`longread.types.${selected.type}`)}>{panelEditor(selected)}</section> : <p>{t('longreadPanel.blockHint')}</p>}
          <label htmlFor="lr-block-name">{t('longread.blockName')}</label>
          <input id="lr-block-name" maxLength={200} value={selected.title ?? ''} onChange={(event) => updateBlock(selected.key, (item) => ({ ...item, title: event.target.value || null }))} />
          <label htmlFor="lr-move-chapter">{t('longread.moveToChapter')}</label>
          <select id="lr-move-chapter" value={chapter.key} onChange={(event) => {
            const destination = event.target.value;
            editor.change((doc) => ({ chapters: doc.chapters.map((item) => item.key === destination ? { ...item, blocks: [...item.blocks, selected] } : item.key === chapter.key ? { ...item, blocks: item.blocks.filter((b) => b.key !== selected.key) } : item) })); setChapterKey(destination);
          }}>{chapters.map((item) => <option key={item.key} value={item.key} disabled={item.key !== chapter.key && item.blocks.length >= 1000}>{item.title || t('longread.untitled')}</option>)}</select>
          <BlockSettingsFields value={selected.settings} motionOnly={selected.type === 'section'} onChange={(value) => updateBlock(selected.key, (item) => ({ ...item, settings: value }))} />
          {editableBlock(selected) && <>
            {selected.type === 'image' && <ImageFields key={selected.key} lessonId={lessonId} image={selected.content as unknown as LongreadImage} inBlockSettings
              onReplace={(type, content) => updateBlock(selected.key, (item) => item.type === 'image' && item.content.fileId === selected.content.fileId ? { ...item, type, content } : item)}
              onChange={(patch) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, ...patch } }))} />}
            {selected.type === 'heading' && <><label style={{ display: 'block', marginBlock: 12 }}><input type="checkbox" style={{ width: 'auto' }} checked={Boolean(selected.content.excludeFromToc)} onChange={(event) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, excludeFromToc: event.target.checked } }))} /> {t('longreadReader.excludeFromToc')}</label><label htmlFor="lr-level">{t('longread.headingLevel')}</label><select id="lr-level" value={Number(selected.content.level)} onChange={(event) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, level: Number(event.target.value) } }))}>{[1, 2, 3].map((n) => <option key={n} value={n}>H{n}</option>)}</select></>}
            {selected.type === 'list' && <label><input type="checkbox" checked={Boolean(selected.content.ordered)} onChange={(event) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, ordered: event.target.checked } }))} /> {t('longread.ordered')}</label>}
            {selected.type === 'note' && <><label htmlFor="lr-tone">{t('longread.noteTone')}</label><select id="lr-tone" value={String(selected.content.tone)} onChange={(event) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, tone: event.target.value } }))}>{['info', 'success', 'warning', 'danger'].map((tone) => <option key={tone} value={tone}>{t(`longread.tones.${tone}`)}</option>)}</select></>}
            {selected.type === 'quote' && <RichTextField id="lr-caption" label={t('longread.caption')} singleLine value={String(selected.content.caption ?? '')} maxLength={500} onChange={(next) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, caption: next } }))} />}
            {selected.type === 'code' && <><label htmlFor="lr-language">{t('longread.language')}</label><input id="lr-language" maxLength={40} value={String(selected.content.language ?? '')} onChange={(event) => updateBlock(selected.key, (item) => ({ ...item, content: { ...item.content, language: event.target.value } }))} /></>}
          </>}
        </>}
        </aside>
      </div>
    </div>
    <BlockGallery open={gallery !== null} onClose={() => setGallery(null)} onInsert={insertFromGallery} onInsertTemplate={insertTemplate} templateRoom={available} />
    <ConfirmDialog open={!!remove} title={t('longread.deleteTitle')} message={t('longread.deleteMessage')} confirmLabel={t('longread.delete')} cancelLabel={t('longread.cancel')} danger onCancel={() => setRemove(null)} onConfirm={() => {
      if (!remove) return;
      if (remove.block ? blockLock(remove.block) : presence.lock('chapter', editor.serverId(remove.chapter))) { setRemove(null); return; }
      editor.change((doc) => ({ chapters: remove.block ? doc.chapters.map((item) => item.key === remove.chapter ? { ...item, blocks: item.blocks.filter((b) => b.key !== remove.block) } : item) : doc.chapters.length > 1 ? doc.chapters.filter((item) => item.key !== remove.chapter) : doc.chapters })); setRemove(null);
    }} />
    <Dialog open={recovery !== null} onClose={() => setRecovery(null)} labelledBy="lr-recovery-title" className="admin-dialog" initialFocusRef={recoveryInput}>
      <h2 id="lr-recovery-title">{t('longread.copyEdits')}</h2>
      <label htmlFor="lr-recovery">{t('longread.recoveryHelp')}</label>
      <textarea style={{ width: '100%' }} id="lr-recovery" ref={recoveryInput} readOnly value={recovery ?? ''} rows={12} />
      {action(t('longread.copy'), () => { recoveryInput.current?.select(); void navigator.clipboard?.writeText(recovery ?? '').then(() => setCopied(true)).catch(() => setCopied(false)); })}
      {copied && <p role="status">{t('longread.copied')}</p>}
      {action(t('longread.close'), () => setRecovery(null))}
    </Dialog>
  </div></LongreadMediaContext.Provider></MediaPlaybackProvider>;
}
