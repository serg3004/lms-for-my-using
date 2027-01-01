import type { LongreadLanguage, LongreadTranslations } from '@lms/shared/longread-translations';
import type { LongreadCompletion } from '@lms/shared/longread-progress';
import type { ExerciseStates, ExerciseResult, PublicExerciseQuestion, WriteLongreadQuestion } from '@lms/shared/longread-exercises';
import type { AssessmentAnswer, QuestionDefinition, QuestionType, QuestionScoringMode } from '@lms/shared/assessment-question-types';
import { apiDownloadRequest, apiRequest, UPLOAD_TIMEOUT_MS } from '../apiClient.js';
import type { EmbedSource } from '@lms/shared/longread-media';
import type { LongreadImageMotion, LongreadLinkPreview } from '@lms/shared/longread-visual';
import type { LongreadMark, LongreadMarkInput } from '@lms/shared/longread-progress';
import type { LongreadBlockSettings, LongreadPublishWarning, LongreadTheme } from '@lms/shared/longread-theme';
import type { ArtworkId } from '@lms/shared/longread-visual';

export type LongreadBlock = {
  id: string; type: string; schemaVersion: number; known: boolean;
  title?: string | null; hidden?: boolean; settings?: LongreadBlockSettings; content: Record<string, unknown>;
};
export type LongreadImage = { fileId: string | null; alt: string; decorative?: boolean; caption: string; width: number; align: 'start' | 'center' | 'end'; motion?: LongreadImageMotion };
export type LongreadChapter = { id: string; title: string; hidden: boolean; anchor: string; cover?: LongreadImage | null; background?: string | null; blocks: LongreadBlock[] };
export type LongreadDraft = {
  /** The course lesson the files and exercises of the document hang on; null for a longread used in no course. */
  lessonId: string | null; longreadId?: string | null; createdBy?: string | null; revision: number; schemaVersion: number;
  settings: { translations?: LongreadTranslations; readingOrder: 'free' | 'sequential'; requiredChapters: number; tableOfContents: 'expanded' | 'collapsed' | 'off'; direction: 'ltr' | 'rtl'; allowCopy: boolean; glossary?: { term: string; definition: string }[]; certificate?: { months: number }; allowPrint?: boolean; slides?: boolean; chapterTransition?: 'none' | 'fade'; chapterReward?: boolean; cover?: LongreadImage | null; theme?: LongreadTheme; grading?: { mode: 'none' | 'test'; assessmentId: string | null }; package?: { viewDays: number | null; blockPrint: boolean } };
  chapters: LongreadChapter[];
};
export type SaveLongread = {
  revision: number; settings: LongreadDraft['settings'];
  chapters: { id?: string; title: string; hidden: boolean; cover?: LongreadImage | null; background?: string | null; blocks: { id?: string; type: string; schemaVersion: number; title: string | null; hidden: boolean; settings?: LongreadBlockSettings; content: Record<string, unknown> }[] }[];
};
/** An editor addresses the document either by a lesson (`<id>`) or by the longread itself (`longread:<id>`). */
export const longreadTarget = (longreadId: string) => `longread:${longreadId}`;
const entityPrefix = 'longread:';
export const longreadPath = (id: string) => id.startsWith(entityPrefix) ? `/longreads/${encodeURIComponent(id.slice(entityPrefix.length))}` : `/lessons/${encodeURIComponent(id)}/longread`;
/** Plan 28.19: which of the saved places are closed to the person now. */
export const checkOfflinePlaces = (places: string[]) => apiRequest<{ unavailable: string[] }>('/longreads/offline-check', { method: 'POST', body: JSON.stringify({ places }) });
const draftPath = (id: string) => id.startsWith(entityPrefix) ? `${longreadPath(id)}/draft` : longreadPath(id);
export const resolveLongreadEmbed = (id: string, input: string) => apiRequest<EmbedSource>(`${longreadPath(id)}/embed/resolve`, { method: 'POST', body: JSON.stringify({ input }) });
/** PR 557: the look new longreads start with; saving it is for administrators. */
export const getDefaultLongreadTheme = () => apiRequest<{ theme: LongreadTheme | null }>('/longreads/default-theme');
export const saveDefaultLongreadTheme = (theme: LongreadTheme) => apiRequest<{ theme: LongreadTheme }>('/longreads/default-theme', { method: 'PUT', body: JSON.stringify(theme) });
export const getLongreadDraft = (id: string) => apiRequest<LongreadDraft>(draftPath(id));
export const saveLongreadDraft = (id: string, input: SaveLongread) => apiRequest<LongreadDraft>(draftPath(id), { method: 'PUT', body: JSON.stringify(input) });

/** PR 550: a row of the longread list (the folder it lies in, whether it is published, the courses it is used in). */
export type LongreadListItem = { id: string; title: string; folderId: string | null; createdBy: string | null; createdAt: string; updatedAt: string; published: boolean; courses: { id: string; title: string }[];
  /** PR 637: in the archive; the number of the last published version (0 = never published); people with a reading record and those who finished. */
  archived: boolean; version: number; readers: number; completed: number };
/** PR 551: the list is filtered, sorted and paged on the server; `folderId: 'root'` is the level outside any folder. */
export type LongreadListQuery = {
  search?: string; status?: 'published' | 'draft'; courseId?: string; excludeCourseId?: string; folderId?: string;
  sort?: 'title' | 'updatedAt' | 'createdAt'; order?: 'asc' | 'desc'; page?: number; perPage?: number;
  /** PR 637: tabs of the library; the archive is shown only for `archive`. */
  scope?: 'all' | 'mine' | 'others' | 'archive';
};
export type LongreadList = { items: LongreadListItem[]; total: number; page: number; perPage: number; counts: { all: number; published: number; draft: number } };
export const listLongreads = (query: LongreadListQuery = {}, signal?: AbortSignal) => {
  const params = new URLSearchParams(Object.entries(query).filter((entry): entry is [string, string | number] => entry[1] !== undefined && entry[1] !== '').map(([key, value]) => [key, String(value)]));
  return apiRequest<LongreadList>(`/longreads${params.size ? `?${params}` : ''}`, { signal });
};
/** PR 637: moves a longread to the archive and back; nothing is deleted. */
export const archiveLongread = (id: string, archived: boolean) => apiRequest<{ id: string; archived: boolean }>(`/longreads/${encodeURIComponent(id)}/${archived ? 'archive' : 'restore'}`, { method: 'POST', body: '{}' });
/** PR 637: a copy with its own files and tests; the title is written by the page in the language of the person. */
export const copyLongread = (id: string, title: string) => apiRequest<{ id: string; title: string }>(`/longreads/${encodeURIComponent(id)}/copy`, { method: 'POST', body: JSON.stringify({ title }) });
/** Creates a longread outside any course; `folderId` puts it into an open folder (administrators only). */
export const createLongread = (title: string, folderId?: string | null, template?: { templateId: string; language: TemplateLanguage }) =>
  apiRequest<{ id: string; title: string }>('/longreads', { method: 'POST', body: JSON.stringify({ title, ...(folderId ? { folderId } : {}), ...(template ?? {}) }) });

/** PR 598: templates a new longread can start from (built-in ones and the organization's own). */
export type TemplateLanguage = 'ru' | 'en' | 'kk' | 'zh';
type TemplateOutline = { id: string; name: string; description: string | null; chapterCount: number; chapterTitles: string[]; preview: string };
export type LongreadTemplates = {
  builtIn: (TemplateOutline & { accent: string; icon: string; art?: ArtworkId })[];
  organization: (TemplateOutline & { createdAt: string; canDelete: boolean })[];
};
export const listLongreadTemplates = (language: TemplateLanguage, signal?: AbortSignal) => apiRequest<LongreadTemplates>(`/longreads/templates?${new URLSearchParams({ language })}`, { signal });
/** Keeps the structure, settings and look of the longread; files, tests and results are not part of a template. */
export const saveLongreadTemplate = (longreadId: string, input: { name: string; description?: string; language: TemplateLanguage }) =>
  apiRequest<{ id: string; name: string }>(`/longreads/${encodeURIComponent(longreadId)}/template`, { method: 'POST', body: JSON.stringify(input) });
export const deleteLongreadTemplate = (templateId: string) => apiRequest<{ id: string }>(`/longreads/templates/${encodeURIComponent(templateId)}`, { method: 'DELETE' });
/** Uses the longread in a course: a lesson of that course shows the same document. */
export const attachLongread = (id: string, input: { courseId: string; required?: boolean }) =>
  apiRequest<LongreadInfo>(`/longreads/${encodeURIComponent(id)}/placements`, { method: 'POST', body: JSON.stringify({ courseId: input.courseId, required: input.required ?? true }) });
/** Takes the longread out of one course; the longread, other courses and what people did stay. */
export const detachLongread = (id: string, placementId: string) =>
  apiRequest<LongreadInfo>(`/longreads/${encodeURIComponent(id)}/placements/${encodeURIComponent(placementId)}`, { method: 'DELETE' });

export type LongreadInfo = {
  id: string; title: string; createdBy: string | null; draftRevision: number | null; published: boolean; otherCourses: number;
  placements: { id: string; courseId: string; courseTitle: string; lessonId: string; order: number; required: boolean; readAgain?: boolean; status: 'draft' | 'published' | 'archived' }[];
};
export const getLongread = (longreadId: string, signal?: AbortSignal) => apiRequest<LongreadInfo>(`/longreads/${encodeURIComponent(longreadId)}`, { signal });


export type ReaderBlock = { id?: string; metricId?: string; question?: PublicExerciseQuestion; type: string; schemaVersion: number; title?: string | null; hidden?: boolean; settings?: LongreadBlockSettings; content: unknown };
export type ReaderChapter = { title: string; anchor: string; cover?: LongreadImage | null; background?: string; blocks: ReaderBlock[] };
export type LongreadReaderDocument = {
  completion?: LongreadCompletion;
  feedbackEnabled?: boolean;
  language?: { primary: LongreadLanguage; requested: LongreadLanguage; available: LongreadLanguage[]; fallbackChapters: string[]; fallbackCover: boolean };
  lessonId: string; version: number | null; schemaVersion: number; preview: boolean; draftRevision?: number; previewState?: LongreadPreviewState;
  settings: LongreadDraft['settings']; chapters: ReaderChapter[];
  navigation: { chapter: string; headingIndex: number | null; scrollFraction?: number; allowedAnchors: string[]; previousAnchor: string | null; nextAnchor: string | null };
};
export const getPublishedLongread = (id: string, chapter?: string, signal?: AbortSignal, language?: LongreadLanguage) => {
  const query = new URLSearchParams({ ...(chapter ? { chapter } : {}), ...(language ? { language } : {}) });
  return apiRequest<LongreadReaderDocument>(`${longreadPath(id)}/published${query.size ? `?${query}` : ''}`, { signal });
};
/** What the preview window keeps while the conditions are checked (never stored by the server). */
export type LongreadPreviewState = { entered: Record<string, number>; passed: string[]; completed: string[]; answers: Record<string, boolean> };
/** `check`: the preview acts as a reader, from the state the window keeps; `action` is one step (continue / finish the chapter). */
export type LongreadPreviewCheck = { state?: LongreadPreviewState; action?: 'continue' | 'complete'; blockId?: string; chapter?: string };
const base64url = (value: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(value)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const getLongreadPreview = (id: string, chapterId?: string, signal?: AbortSignal, check?: LongreadPreviewCheck) => {
  const query = new URLSearchParams({
    ...(chapterId ? { chapterId } : {}),
    ...(check ? { check: 'true', ...(check.state ? { state: base64url(check.state) } : {}), ...(check.action ? { action: check.action } : {}), ...(check.blockId ? { blockId: check.blockId } : {}), ...(check.chapter ? { chapter: check.chapter } : {}) } : {}),
  }).toString();
  return apiRequest<LongreadReaderDocument>(`${longreadPath(id)}/preview${query ? `?${query}` : ''}`, { signal });
};
export const saveReadingPosition = (id: string, input: { version: number; chapter: string; language?: LongreadLanguage; headingIndex?: number | null; scrollFraction?: number; mode: 'navigate' | 'bookmark'; offline?: { userId: string; occurredAt: number; complete?: true } }, signal?: AbortSignal) => apiRequest<LongreadReaderDocument>(`${longreadPath(id)}/position`, { method: 'PUT', body: JSON.stringify(input), signal });

/** PR 593: the reader's own bookmarks, notes and highlights in this place (a course lesson, or the longread read on its own). */
export const listLongreadMarks = (id: string, signal?: AbortSignal) => apiRequest<LongreadMark[]>(`${longreadPath(id)}/marks`, { signal });
export const saveLongreadMark = (id: string, blockId: string, input: LongreadMarkInput) => apiRequest<{ mark: LongreadMark | null }>(`${longreadPath(id)}/marks/${encodeURIComponent(blockId)}`, { method: 'PUT', body: JSON.stringify(input) });
export const deleteLongreadMark = (id: string, blockId: string) => apiRequest<void>(`${longreadPath(id)}/marks/${encodeURIComponent(blockId)}`, { method: 'DELETE' });
/** PR 593: deletes a longread that is in no course. */
export const deleteLongread = (longreadId: string) => apiRequest<{ id: string }>(`/longreads/${encodeURIComponent(longreadId)}`, { method: 'DELETE' });

export type LongreadFile = { id: string; fileName: string; mimeType: string; sizeBytes: number; scanStatus: 'pending' | 'scanning' | 'available' | 'rejected' | null; scanReason?: string | null };
export const createLongreadFiles = (id: string, files: { fileName: string; mimeType: string; sizeBytes: number }[]) => apiRequest<LongreadFile[]>(`${longreadPath(id)}/files`, { method: 'POST', body: JSON.stringify({ files }) });
/** PR 635: "choose from uploaded": the checked pictures of this longread, newest first. */
export const listLongreadImages = (id: string, signal?: AbortSignal) => apiRequest<LongreadFile[]>(`${longreadPath(id)}/files?kind=image`, { signal });
/** The common library: checked pictures of every longread the person may edit. */
export type LibraryPicture = LongreadFile & { longreadId: string; longreadTitle: string };
export const listPictureLibrary = (id: string, signal?: AbortSignal) => apiRequest<LibraryPicture[]>(`${longreadPath(id)}/files?kind=image&scope=library`, { signal });
/** The bytes of a checked picture, for its author. */
export const getPictureBytes = (id: string, fileId: string, signal?: AbortSignal) => apiDownloadRequest(`${longreadPath(id)}/files/${encodeURIComponent(fileId)}/content`, 60_000, { cache: 'no-store', signal });
export const getLongreadFile = (id: string, fileId: string, signal?: AbortSignal) => apiRequest<LongreadFile>(`${longreadPath(id)}/files/${encodeURIComponent(fileId)}`, { signal });
export const deleteLongreadFile = (id: string, fileId: string) => apiRequest<{ id: string }>(`${longreadPath(id)}/files/${encodeURIComponent(fileId)}`, { method: 'DELETE' });
export const getLongreadFileUrl = (id: string, fileId: string, version: number | null, signal?: AbortSignal) => apiRequest<{ url: string; expiresIn: number; fileName: string; mimeType: string; sizeBytes: number; animated?: boolean }>(`${longreadPath(id)}/files/${encodeURIComponent(fileId)}/${version === null ? 'preview' : `download?version=${version}`}`, { signal });
export const getOfflineLongreadFile = (id: string, fileId: string, input: ReaderChapterTarget, signal: AbortSignal) => {
  const query = new URLSearchParams({ version: String(input.version), chapter: input.chapter, ...(input.language ? { language: input.language } : {}) });
  return apiDownloadRequest(`${longreadPath(id)}/files/${encodeURIComponent(fileId)}/offline-content?${query}`, 60_000, { cache: 'no-store', signal });
};

export type LongreadBankQuestion = { id: string; assessmentId: string; type: QuestionType; title: string; text: string | null; definition: QuestionDefinition | null;
  scoringMode: QuestionScoringMode; material?: string | null; updatedAt: string; options: { id: string; text: string | null; imageUrl: string | null; material?: string | null; isCorrect: boolean; order: number }[] };
export type LongreadQuestionBank = { id: string; title: string; passingScore: number; maxAttempts: number | null; questions: LongreadBankQuestion[] }[];
export const getLongreadQuestionBank = (id: string) => apiRequest<LongreadQuestionBank>(`${longreadPath(id)}/questions`);
export const writeLongreadQuestion = (id: string, revision: number, question: WriteLongreadQuestion) => apiRequest<{ questionId: string; revision: number }>(`${longreadPath(id)}/questions`, { method: 'POST', body: JSON.stringify({ revision, question }) });
export const getExerciseStates = (id: string, version: number, signal?: AbortSignal) => apiRequest<ExerciseStates>(`${longreadPath(id)}/exercises?version=${version}`, { signal });
export const submitLongreadExercise = (id: string, blockId: string, input: { version: number; requestId: string; expectedAttempt: number; answer: AssessmentAnswer }) => apiRequest<ExerciseStates & { acceptedAttemptId: string; acceptedResult: ExerciseResult }>(`${longreadPath(id)}/exercises/${encodeURIComponent(blockId)}/attempts`, { method: 'POST', body: JSON.stringify(input) });
export const previewLongreadExercise = (id: string, blockId: string, revision: number, answer: AssessmentAnswer) => apiRequest<ExerciseResult>(`${longreadPath(id)}/exercises/${encodeURIComponent(blockId)}/preview`, { method: 'POST', body: JSON.stringify({ revision, answer }) });
export const finishLongreadTest = (id: string, version: number, assessmentId: string) => apiRequest<{ attemptId: string; state: ExerciseStates }>(`${longreadPath(id)}/exercises/finish`, { method: 'POST', body: JSON.stringify({ version, assessmentId }) });

export const publishLongread = (id: string, revision: number) => apiRequest<{ version: number; warnings?: LongreadPublishWarning[]; incompleteLanguages?: { language: LongreadLanguage; missing: number }[] }>(`${longreadPath(id)}/publish`, { method: 'POST', body: JSON.stringify({ revision }) });

/** PR 638: the published versions of a document, newest first; the editor shows the number in its header. */
export const listLongreadVersions = (id: string) => apiRequest<{ draftRevision: number; versions: { number: number; published: boolean }[] }>(`${longreadPath(id)}/versions`);
/** PR 638: renames a longread that lives on its own (the title in the editor header). */
export const renameLongread = (longreadId: string, title: string) => apiRequest<{ id: string; title: string }>(`/longreads/${encodeURIComponent(longreadId)}`, { method: 'PATCH', body: JSON.stringify({ title }) });

/** PR 639: what publishing would do now: blocking reasons, accessibility remarks and languages that are not complete. */
export type LongreadPublishCheck = { ok: boolean; reasons: { code: string; message?: string }[]; warnings: LongreadPublishWarning[]; incompleteLanguages?: { language: LongreadLanguage; missing: number }[] };
export const unpublishLongread = (id: string) => apiRequest<void>(`${longreadPath(id)}/unpublish`, { method: 'POST' });
export const checkLongreadPublish = (id: string) => apiRequest<LongreadPublishCheck>(`${longreadPath(id)}/publish-check`);

export const completeLongreadChapter = (id: string, input: { version: number; chapter: string; blockId?: string; language?: LongreadLanguage }) => apiRequest<LongreadReaderDocument>(`${longreadPath(id)}/completion`, { method: 'POST', body: JSON.stringify(input) });

/** PR 548: people (or a department) read the longread again, in one place: a course, or on their own when `courseId` is null. */
export type ResetLongreadProgress = { courseId: string | null; userIds: string[]; departmentIds: string[]; includeDescendants: boolean };
export const resetLongreadProgress = (longreadId: string, input: ResetLongreadProgress) =>
  apiRequest<{ reset: number; skipped: number }>(`/longreads/${encodeURIComponent(longreadId)}/progress/reset`, { method: 'POST', body: JSON.stringify(input) });

/** PR 552: giving a longread to people, "my materials" and the link. */
export type LongreadAssignmentTarget = 'user' | 'group' | 'department';
export type LongreadReadingStatus = 'not_started' | 'in_progress' | 'completed';
export type LongreadAssigned = { linkEnabled: boolean; items: { userId: string; name: string; dueAt: string; status: LongreadReadingStatus }[] };
export type MyLongread = { longreadId: string; title: string; dueAt: string; status: LongreadReadingStatus; source: LongreadAssignmentSource };
const assignPath = (id: string) => `/longreads/${encodeURIComponent(id)}`;
export const listMyLongreads = (signal?: AbortSignal) => apiRequest<MyLongread[]>('/longreads/standalone/mine', { signal });
export const listAssignableLongreads = (signal?: AbortSignal) => apiRequest<{ id: string; title: string }[]>('/longreads/standalone/assignable', { signal });
export const listLongreadAssigned = (id: string, signal?: AbortSignal) => apiRequest<LongreadAssigned>(`${assignPath(id)}/assignments`, { signal });
export const assignLongread = (id: string, input: { target: LongreadAssignmentTarget; targetId: string; dueAt: string }) =>
  apiRequest<{ assigned: number; changed: number }>(`${assignPath(id)}/assignments`, { method: 'POST', body: JSON.stringify(input) });
export const setLongreadLink = (id: string, enable: boolean) => apiRequest<{ token: string | null }>(`${assignPath(id)}/link`, { method: enable ? 'POST' : 'DELETE' });
export const openLongreadLink = (id: string, token: string) => apiRequest<{ allowed: true; title: string }>(`${assignPath(id)}/link/open`, { method: 'POST', body: JSON.stringify({ token }) });
export const getLongreadAccess = (id: string, signal?: AbortSignal) => apiRequest<{ allowed: true; title: string }>(`${assignPath(id)}/standalone/access`, { signal });

export type ReaderChapterTarget = { version: number; chapter: string; language?: LongreadLanguage };
export type LongreadInteractionEvent = 'opened' | 'clicked' | 'flipped' | 'marker' | 'step' | 'animation';
export type LongreadInteraction = { blockId: string; event: LongreadInteractionEvent; count: number };
export type LongreadFeedback = { id: string; rating: 'useful' | 'unclear'; question: string | null; reply: string | null };
export type LongreadFeedbackItem = LongreadFeedback & { chapter: string; place: string; user: { firstName: string | null; lastName: string | null } };
export type LongreadFeedbackPage = { items: LongreadFeedbackItem[]; total: number; perPage: number; page: number };

export const recordLongreadInteractions = (id: string, input: ReaderChapterTarget & { token: string; sequence: number; seconds: number; lastBlock: string | null; events: LongreadInteraction[] }) =>
  apiRequest<void>(`${longreadPath(id)}/interactions`, { method: 'POST', body: JSON.stringify(input), keepalive: true });
export const getMyLongreadFeedback = (id: string, input: ReaderChapterTarget, signal?: AbortSignal) =>
  apiRequest<LongreadFeedback | null>(`${longreadPath(id)}/chapter-feedback?${new URLSearchParams({ ...input, version: String(input.version) })}`, { signal });
export const saveMyLongreadFeedback = (id: string, input: ReaderChapterTarget & { rating: LongreadFeedback['rating']; question?: string }) =>
  apiRequest<LongreadFeedback>(`${longreadPath(id)}/chapter-feedback`, { method: 'PUT', body: JSON.stringify(input) });
export const getLongreadFeedback = (id: string, place: string, page: number, language?: LongreadLanguage, signal?: AbortSignal) =>
  apiRequest<LongreadFeedbackPage>(`${assignPath(id)}/analytics/feedback?${new URLSearchParams({ place, page: String(page), ...(language ? { language } : {}) })}`, { signal });
export const replyToLongreadFeedback = (id: string, feedbackId: string, reply: string) =>
  apiRequest<void>(`${assignPath(id)}/analytics/feedback/${encodeURIComponent(feedbackId)}/reply`, { method: 'PUT', body: JSON.stringify({ reply }) });

/** PR 553: analytics of one longread by the place it is read in. */
export type LongreadAnalyticsSummary = { readers: number; completed: number; inProgress: number; notStarted: number; completionPercent: number; averageProgress: number; medianSecondsToFinish: number | null };
export type LongreadAnalytics = {
  longread: { id: string; title: string; version?: number | null }; place: string;
  places: (LongreadAnalyticsSummary & { key: string; kind: 'standalone' | 'course'; title: string | null })[];
  summary: LongreadAnalyticsSummary;
  engagement: {
    time: { anchor: string; title: string; seconds: number }[];
    blocks: { id: string; chapter: string; block: string | null; number: number; interactive: boolean; opened: number; clicked: number; flipped: number; marker: number; step: number; animation: number; left: number }[];
  };
  /** PR 555: set when the longread is graded by a test; null otherwise. */
  grading: { assessmentId: string; title: string; graded: number; passed: number; averagePercent: number } | null;
  chapters: { anchor: string; title: string; entered: number; completed: number; medianSeconds: number | null }[];
  exercises: { assessmentId: string; title: string; attempts: number; people: number; passed: number; averagePercent: number }[];
  readers: { total: number; page: number; perPage: number; items: { userId: string; name: string; department: string | null; place: { courseId: string; title: string } | null; status: LongreadReadingStatus; percent: number; chapter: string | null; startedAt: string | null; updatedAt: string | null; completedAt: string | null; grade: { percent: number; passed: boolean } | null }[] };
};
export const getLongreadAnalytics = (id: string, query: { place: string; page: number; language?: LongreadLanguage; search?: string; status?: LongreadReadingStatus }, signal?: AbortSignal) =>
  apiRequest<LongreadAnalytics>(`${assignPath(id)}/analytics?${new URLSearchParams({ place: query.place, page: String(query.page), perPage: '25', ...(query.language ? { language: query.language } : {}), ...(query.search ? { search: query.search } : {}), ...(query.status ? { status: query.status } : {}) })}`, { signal });
export const downloadLongreadAnalytics = (id: string, place: string, locale: string, language?: LongreadLanguage) =>
  apiDownloadRequest(`${assignPath(id)}/analytics/export?${new URLSearchParams({ place, locale, ...(language ? { language } : {}) })}`, 60_000);
/** PR 556: the server reads the title, description and picture address of a page; only public HTTPS addresses are allowed. */
export const fetchLongreadLinkPreview = (id: string, url: string) => apiRequest<LongreadLinkPreview>(`${longreadPath(id)}/link-preview`, { method: 'POST', body: JSON.stringify({ url }) });

export const downloadLongreadExchange = (id: string) =>
  apiDownloadRequest(`${assignPath(id)}/exchange/export`, UPLOAD_TIMEOUT_MS);
export const issueLongreadExchangeCode = (id: string) =>
  apiRequest<{ code: string; expiresAt: string }>(`${assignPath(id)}/exchange/code`, { method: 'POST' });
export const importLongreadFile = (file: File) => {
  const body = new FormData();
  body.append('file', file);
  return apiRequest<{ id: string; title: string }>('/longreads/exchange/import', { method: 'POST', body });
};
export const redeemLongreadExchangeCode = (code: string) =>
  apiRequest<{ id: string; title: string }>('/longreads/exchange/redeem', { method: 'POST', body: JSON.stringify({ code }) }, UPLOAD_TIMEOUT_MS);

export type LongreadAssignmentSource = 'manual' | 'rule' | 'catalog' | 'remedial';
export type LongreadRuleTarget = 'department' | 'group' | 'role';
export type LongreadRuleInput = { target: LongreadRuleTarget; targetId: string; dueDays: number };
export type LongreadCatalogSettings = {
  catalogListed: boolean;
  catalogDescription: string | null;
  catalogCoverUrl: string | null;
  catalogDueDays: number;
};
export type LongreadAccessSettings = {
  rules: (LongreadRuleInput & { id: string; enabled: boolean })[];
  departments: { id: string; name: string }[];
  groups: { id: string; name: string }[];
  catalog: LongreadCatalogSettings | null;
};
type LongreadRuleHistory = { items: { userId: string; name: string; assignedAt: string }[]; hasNext: boolean };
type LongreadCatalogItem = Omit<LongreadCatalogSettings, 'catalogListed'> & { id: string; title: string };

export const getLongreadAccessSettings = (id: string, signal?: AbortSignal) =>
  apiRequest<LongreadAccessSettings>(`${assignPath(id)}/access-settings`, { signal });
export const createLongreadRule = (id: string, input: LongreadRuleInput) =>
  apiRequest<{ id: string }>(`${assignPath(id)}/assignment-rules`, { method: 'POST', body: JSON.stringify(input) });
const rulePath = (id: string, ruleId: string) => `${assignPath(id)}/assignment-rules/${encodeURIComponent(ruleId)}`;
export const setLongreadRuleEnabled = (id: string, ruleId: string, enabled: boolean) =>
  apiRequest<{ enabled: boolean }>(rulePath(id, ruleId), { method: 'PATCH', body: JSON.stringify({ enabled }) });
export const listLongreadRuleHistory = (id: string, ruleId: string, page: number, signal?: AbortSignal) =>
  apiRequest<LongreadRuleHistory>(`${rulePath(id, ruleId)}/history?page=${page}`, { signal });
export const saveLongreadCatalogSettings = (id: string, input: LongreadCatalogSettings) =>
  apiRequest<LongreadCatalogSettings>(`${assignPath(id)}/catalog`, { method: 'PUT', body: JSON.stringify(input) });
export const listLongreadCatalog = (signal?: AbortSignal) =>
  apiRequest<LongreadCatalogItem[]>('/longreads/standalone/catalog', { signal });
export const enrollLongread = (id: string) =>
  apiRequest<{ enrolled: true }>(`${assignPath(id)}/catalog/enroll`, { method: 'POST' });

export type LongreadEditTarget = { kind: 'chapter' | 'block'; id: string };
export type LongreadEditLock = LongreadEditTarget & { name: string; expiresAt: number };
export const updateLongreadPresence = (id: string, sessionId: string, target: LongreadEditTarget | null, keepalive = false) =>
  apiRequest<{ revision: number; locks: LongreadEditLock[] }>(`/longreads/${id}/editor-presence`, {
    method: 'POST', body: JSON.stringify({ sessionId, target }), keepalive,
  });
export const getLongreadCollaborators = (id: string, search: string) =>
  apiRequest<{ canInvite: boolean; candidates: { id: string; name: string }[]; history: { id: string; name: string | null; createdAt: string }[] }>(
    `/longreads/${id}/collaborators?${new URLSearchParams({ search })}`,
  );
export const inviteLongreadCollaborator = (id: string, userId: string) =>
  apiRequest<{ invited: boolean }>(`/longreads/${id}/collaborators`, { method: 'POST', body: JSON.stringify({ userId }) });
