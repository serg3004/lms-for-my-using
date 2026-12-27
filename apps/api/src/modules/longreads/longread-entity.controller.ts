import { editorPresenceSchema } from './longread-editor-leases.js';
import { longreadCompletionInputSchema, longreadMarkInputSchema } from '@lms/shared/longread-progress';
import { Body, Controller, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Patch, Post, Put, Query, Req, UseGuards, UseInterceptors } from '@nestjs/common';
import { z } from 'zod';
import { assessmentAnswerSchema } from '@lms/shared/assessment-question-types';
import { finishLongreadTestSchema, writeLongreadQuestionSchema } from '@lms/shared/longread-exercises';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { resolveLongreadEmbed } from './longread-embed.js';
import { fetchLinkPreview } from './longread-link-preview.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadTemplatesService, saveTemplateSchema, templateLanguageSchema } from './longread-templates.service.js';
import { LongreadExercisesService } from './longread-exercises.service.js';
import { LongreadQuestionBankService } from './longread-question-bank.service.js';
import { LongreadProgressService, resetProgressSchema } from './longread-progress.service.js';
import { LongreadMarksService } from './longread-marks.service.js';
import { LongreadReaderService } from './longread-reader.service.js';
import { LongreadVersionsService } from './longread-versions.service.js';
import { LongreadsService } from './longreads.service.js';
import { previewCheck } from './longread-preview-check.js';
import { longreadPositionSchema, longreadPreviewQuerySchema, longreadReaderQuerySchema, saveLongreadSchema } from './longreads.schemas.js';
import { ObjectAccessGuard, ObjectAccessList, ObjectAccessListInterceptor, ObjectAccessScope } from '../object-access/public.js';
import { Undoable } from '../undo/public.js';
const revisionSchema = z.object({ revision: z.number().int().min(1) }).strict();
const titleSchema = z.object({ title: z.string().trim().min(1).max(200) }).strict();
/** PR 598: `templateId` starts the longread from a template (a ready-made `builtin:…` one or one of the organization); `language` picks the text of a ready-made template. */
const createSchema = titleSchema.extend({ folderId: z.string().uuid().nullable().optional(), templateId: z.string().min(1).max(80).optional(), language: templateLanguageSchema.optional() }).strict();
const templateQuerySchema = z.object({ language: templateLanguageSchema.optional() }).strict();
/** PR 551: the list of longreads, filtered, sorted and paged on the server. `folderId=root` is the level outside any folder. */
const listQuerySchema = z.object({
  search: z.string().trim().max(100).optional(), status: z.enum(['published', 'draft']).optional(),
  courseId: z.string().uuid().optional(), excludeCourseId: z.string().uuid().optional(),
  folderId: z.union([z.literal('root'), z.string().uuid()]).transform((value) => value === 'root' ? null : value).optional(),
  sort: z.enum(['title', 'updatedAt', 'createdAt']).optional(), order: z.enum(['asc', 'desc']).optional(), scope: z.enum(['all', 'mine', 'others', 'archive']).optional(),
  page: z.coerce.number().int().min(1).max(10_000).optional(), perPage: z.coerce.number().int().min(1).max(100).optional(),
}).strict();
const attachSchema = z.object({ courseId: z.string().uuid(), required: z.boolean().default(true), readAgain: z.boolean().default(false) }).strict();
/** No `courseId` = the standalone place: the longread is read on its own, with its own progress. */
const courseQuerySchema = longreadReaderQuerySchema.extend({ courseId: z.string().uuid().optional() });

/**
 * PR 547: the longread as an entity of its own. Authors reach the draft, publishing, versions and preview here by the
 * longread id (no course needed); learners still read through a course the longread is used in. The lesson routes in
 * `LongreadsController` stay as the transitional layer.
 */
@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadEntityController {
  constructor(
    private readonly entities: LongreadEntityService,
    private readonly templates: LongreadTemplatesService,
    private readonly longreads: LongreadsService,
    private readonly versions: LongreadVersionsService,
    private readonly reader: LongreadReaderService,
    private readonly marks: LongreadMarksService,
    private readonly progress: LongreadProgressService,
    private readonly questionBank: LongreadQuestionBankService,
    private readonly exercises: LongreadExercisesService,
  ) {}

  @Get()
  @Roles(...rolePolicies.lessonsCreate)
  @UseInterceptors(ObjectAccessListInterceptor)
  @ObjectAccessList('longread')
  list(@Query() query: unknown, @Req() req: AuthenticatedRequest) {
    return this.entities.list(req.currentUser!, listQuerySchema.parse(query));
  }

  @Post()
  @Roles(...rolePolicies.lessonsCreate)
  async create(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const input = createSchema.parse(body);
    const user = req.currentUser!;
    const template = input.templateId ? await this.templates.resolve(user, input.templateId, input.language ?? 'ru') : null;
    return this.entities.create(user, input.title, input.folderId ?? null, template);
  }

  /** PR 598: the template catalog. Declared before `:id` so the word is never read as an id. */
  @Get('templates')
  @Roles(...rolePolicies.lessonsCreate)
  listTemplates(@Query() query: unknown, @Req() req: AuthenticatedRequest) {
    return this.templates.list(req.currentUser!, templateQuerySchema.parse(query).language ?? 'ru');
  }

  @Undoable('longreadTemplate') @Delete('templates/:templateId')
  @Roles(...rolePolicies.lessonsCreate)
  removeTemplate(@Param('templateId', ParseUUIDPipe) templateId: string, @Req() req: AuthenticatedRequest) {
    return this.templates.remove(req.currentUser!, templateId);
  }

  /** PR 557: the look new longreads start with. Declared before `:id` so the word is never read as an id. */
  @Get('default-theme')
  @Roles(...rolePolicies.lessonsCreate)
  async defaultTheme(@Req() req: AuthenticatedRequest) {
    return { theme: await this.entities.defaultTheme(req.currentUser!.organizationId) };
  }

  @Put('default-theme')
  @Roles(...rolePolicies.organizationFeaturesWrite)
  saveDefaultTheme(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.entities.saveDefaultTheme(req.currentUser!, body);
  }

  @Get(':id')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  get(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.entities.get(id, req.currentUser!);
  }

  @Patch(':id')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  rename(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.entities.rename(id, req.currentUser!, titleSchema.parse(body).title);
  }

  /** PR 598: saves the draft of the longread as a template of the organization (no files, tests, results or people). */
  @Post(':id/template')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  saveAsTemplate(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.templates.save(req.currentUser!, id, saveTemplateSchema.parse(body));
  }

  /** PR 593: deleting needs the longread to be out of every course first (take it out with «Disconnect from course»). */
  @Undoable('longread') @Delete(':id')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  remove(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.entities.remove(id, req.currentUser!);
  }

  /** PR 637: the archive of the library. Nothing is deleted: the longread, its files and what people did stay. */
  @Undoable('longreadArchive') @Post(':id/archive')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  archive(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.entities.setArchived(req.currentUser!, id, true);
  }

  @Post(':id/restore')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  restore(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.entities.setArchived(req.currentUser!, id, false);
  }

  @Post(':id/placements')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  attach(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.entities.attach(id, req.currentUser!, attachSchema.parse(body));
  }

  @Undoable('longreadPlacement') @Delete(':id/placements/:placementId')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  detach(@Param('id', ParseUUIDPipe) id: string, @Param('placementId', ParseUUIDPipe) placementId: string, @Req() req: AuthenticatedRequest) {
    return this.entities.detach(id, placementId, req.currentUser!);
  }

  @Post(':id/editor-presence')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  editorPresence(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.entities.editorPresence(id, req.currentUser!, editorPresenceSchema.parse(body));
  }

  @Get(':id/collaborators')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  collaborators(@Param('id', ParseUUIDPipe) id: string, @Query('search') search: unknown, @Req() req: AuthenticatedRequest) {
    return this.entities.collaborators(id, req.currentUser!, z.string().trim().max(100).optional().parse(search) ?? '');
  }

  @Post(':id/collaborators')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  inviteCollaborator(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { userId } = z.object({ userId: z.uuid() }).strict().parse(body);
    return this.entities.inviteCollaborator(id, req.currentUser!, userId);
  }

  @Get(':id/draft')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async getDraft(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.longreads.getDraft({ longreadId: id }, req.currentUser!.organizationId);
  }

  @Put(':id/draft')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async saveDraft(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const input = saveLongreadSchema.parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.longreads.saveDraft({ longreadId: id }, req.currentUser!.organizationId, input, req.currentUser!.id);
  }

  @Post(':id/embed/resolve')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async resolveEmbed(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { input } = z.object({ input: z.string().trim().min(1).max(8192) }).strict().parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return resolveLongreadEmbed(input);
  }

  @Post(':id/link-preview')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async linkPreview(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { url } = z.object({ url: z.string().trim().min(1).max(2048) }).strict().parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return fetchLinkPreview(url);
  }

  @Post(':id/chapters/:chapterId/duplicate')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async duplicateChapter(@Param('id', ParseUUIDPipe) id: string, @Param('chapterId', ParseUUIDPipe) chapterId: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { revision } = revisionSchema.parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.longreads.duplicateChapter({ longreadId: id }, chapterId, req.currentUser!.organizationId, revision, req.currentUser!.id);
  }

  @Get(':id/publish-check')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async publishCheck(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.versions.publishCheck({ longreadId: id }, req.currentUser!.organizationId);
  }

  @Post(':id/publish')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async publish(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { revision } = revisionSchema.parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.versions.publish({ longreadId: id }, req.currentUser!.organizationId, revision, req.currentUser!.id);
  }

  @Post(':id/unpublish')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async unpublish(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.versions.unpublish({ longreadId: id }, req.currentUser!.organizationId, req.currentUser!.id);
  }

  @Get(':id/versions')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async listVersions(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.versions.listVersions({ longreadId: id }, req.currentUser!.organizationId);
  }

  @Post(':id/versions/:number/restore')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async restoreVersion(@Param('id', ParseUUIDPipe) id: string, @Param('number', ParseIntPipe) number: number, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const { revision } = revisionSchema.parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.versions.restoreVersion({ longreadId: id }, req.currentUser!.organizationId, number, revision, req.currentUser!.id);
  }

  @Get(':id/preview')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async preview(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    const parsed = longreadPreviewQuerySchema.parse(query);
    return this.reader.preview({ longreadId: id }, req.currentUser!.organizationId, parsed.chapterId, previewCheck(parsed));
  }

  /** The place a person reads in: the course named by `courseId`, or the longread on its own. */
  private place(id: string, courseId: string | undefined, req: AuthenticatedRequest) {
    return courseId ? this.entities.lessonInCourse(id, courseId, req.currentUser!.organizationId) : Promise.resolve({ longreadId: id });
  }

  /** Progress is kept per place: the course named by `courseId`, or on its own when it is left out. */
  @Get(':id/published')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async readPublished(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    const { courseId, chapter, language } = courseQuerySchema.parse(query);
    return this.reader.read(await this.place(id, courseId, req), req.currentUser!, chapter, language);
  }

  @Put(':id/position')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async saveReadingPosition(@Param('id', ParseUUIDPipe) id: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.reader.position(await this.place(id, courseId, req), req.currentUser!, longreadPositionSchema.parse(body));
  }

  /** PR 593: the reader's own bookmarks, notes and highlights in this place. Always the signed-in person's own. */
  @Get(':id/marks')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async listMarks(@Param('id', ParseUUIDPipe) id: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Req() req: AuthenticatedRequest) {
    return this.marks.list(await this.place(id, courseId, req), req.currentUser!);
  }

  @Put(':id/marks/:blockId')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async saveMark(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return { mark: await this.marks.save(await this.place(id, courseId, req), req.currentUser!, blockId, longreadMarkInputSchema.parse(body)) };
  }

  @Delete(':id/marks/:blockId')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async deleteMark(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Req() req: AuthenticatedRequest) {
    await this.marks.remove(await this.place(id, courseId, req), req.currentUser!, blockId);
  }

  @Post(':id/completion')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async completeChapter(@Param('id', ParseUUIDPipe) id: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.reader.complete(await this.place(id, courseId, req), req.currentUser!, longreadCompletionInputSchema.parse(body));
  }

  /** PR 549: the exercise questions of the longread (its own tests), for authors. */
  @Get(':id/questions')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async questions(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.questionBank.list({ longreadId: id }, req.currentUser!.organizationId);
  }

  @Post(':id/questions')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async saveQuestion(@Param('id', ParseUUIDPipe) id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const { revision, question } = z.object({ revision: z.number().int().min(1), question: writeLongreadQuestionSchema }).strict().parse(raw);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.questionBank.save({ longreadId: id }, req.currentUser!.organizationId, revision, question, req.currentUser!.id);
  }

  @Post(':id/exercises/:blockId/preview')
  @Roles(...rolePolicies.lessonsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async previewExercise(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const { revision, answer } = z.object({ revision: z.number().int().min(1), answer: assessmentAnswerSchema }).strict().parse(raw);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.exercises.preview({ longreadId: id }, blockId, req.currentUser!.organizationId, revision, answer);
  }

  /** The learner's exercise calls: the place is the course named by `courseId`, or reading on one's own. */
  @Get(':id/exercises')
  @Roles(...rolePolicies.lessonsRead)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'open')
  async exerciseStates(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    const { version, courseId } = z.object({ version: z.coerce.number().int().min(1), courseId: z.string().uuid().optional() }).strict().parse(query);
    return this.exercises.states(await this.place(id, courseId, req), req.currentUser!, version);
  }

  @Post(':id/exercises/finish')
  @Roles(...rolePolicies.assessmentAttemptsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async finishExercises(@Param('id', ParseUUIDPipe) id: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const { version, assessmentId } = finishLongreadTestSchema.parse(raw);
    return this.exercises.finish(await this.place(id, courseId, req), req.currentUser!, version, assessmentId);
  }

  @Post(':id/exercises/:blockId/attempts')
  @Roles(...rolePolicies.assessmentAttemptsCreate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  async submitExercise(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Query('courseId', new ParseUUIDPipe({ optional: true })) courseId: string | undefined, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    return this.exercises.submit(await this.place(id, courseId, req), blockId, req.currentUser!, raw);
  }

  /** The administrator, and a manager for their own team: people (or a group, a department) read the longread again. */
  @Post(':id/progress/reset')
  @Roles(...rolePolicies.usersUpdate)
  @UseGuards(ObjectAccessGuard)
  @ObjectAccessScope('longread', 'id', 'edit')
  resetProgress(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    return this.progress.reset(id, req.currentUser!, resetProgressSchema.parse(body));
  }
}
