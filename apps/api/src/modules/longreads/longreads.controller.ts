import { longreadCompletionInputSchema, longreadMarkInputSchema } from '@lms/shared/longread-progress';
import { LongreadExercisesService } from './longread-exercises.service.js';
import { LongreadQuestionBankService } from './longread-question-bank.service.js';
import { writeLongreadQuestionSchema, finishLongreadTestSchema } from '@lms/shared/longread-exercises';
import { assessmentAnswerSchema } from '@lms/shared/assessment-question-types';
import { LongreadMarksService } from './longread-marks.service.js';
import { LongreadReaderService } from './longread-reader.service.js';
import { Body, Controller, Delete, Get, Param, ParseIntPipe, ParseUUIDPipe, Post, Put, Query, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { AuthGuard } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { Roles, rolePolicies } from '../auth/public.js';
import { RolesGuard } from '../auth/public.js';
import { CourseAccessGuard, CourseScope } from '../course-access/public.js';
import { previewCheck } from './longread-preview-check.js';
import { longreadPositionSchema, longreadPreviewQuerySchema, longreadReaderQuerySchema, saveLongreadSchema } from './longreads.schemas.js';
import { LongreadVersionsService } from './longread-versions.service.js';
import { LongreadsService } from './longreads.service.js';
import { resolveLongreadEmbed } from './longread-embed.js';
import { fetchLinkPreview } from './longread-link-preview.js';

const duplicateChapterSchema = z.object({ revision: z.number().int().min(1) }).strict();
/** `revision` is the draft revision the author saw: publishing or restoring a draft that changed since is a 409. */
const draftRevisionSchema = duplicateChapterSchema;

/** The draft is for people who edit lessons; learners get the published version in PR 382/385. */
@Controller()
@UseGuards(AuthGuard, RolesGuard, CourseAccessGuard)
export class LongreadsController {
  constructor(
    private readonly longreadsService: LongreadsService,
    private readonly versions: LongreadVersionsService,
    private readonly reader: LongreadReaderService,
    private readonly exercises?: LongreadExercisesService,
    private readonly questionBank?: LongreadQuestionBankService,
    private readonly marks?: LongreadMarksService,
  ) {}

  @Get('lessons/:id/longread/questions')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  questions(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.questionBank!.list(id, req.currentUser!.organizationId);
  }

  @Post('lessons/:id/longread/questions')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  saveQuestion(@Param('id', ParseUUIDPipe) id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const { revision, question } = z.object({ revision: z.number().int().min(1), question: writeLongreadQuestionSchema }).strict().parse(raw);
    return this.questionBank!.save(id, req.currentUser!.organizationId, revision, question, req.currentUser!.id);
  }

  @Get('lessons/:id/longread/exercises')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  exerciseStates(@Param('id', ParseUUIDPipe) id: string, @Query() query: unknown, @Req() req: AuthenticatedRequest) {
    const { version } = z.object({ version: z.coerce.number().int().min(1) }).strict().parse(query);
    return this.exercises!.states(id, req.currentUser!, version);
  }

  @Post('lessons/:id/longread/exercises/:blockId/attempts')
  @Roles(...rolePolicies.assessmentAttemptsCreate)
  @CourseScope('param', 'id', 'lesson')
  submitExercise(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    return this.exercises!.submit(id, blockId, req.currentUser!, raw);
  }

  @Post('lessons/:id/longread/exercises/:blockId/preview')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  previewExercise(@Param('id', ParseUUIDPipe) id: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const { revision, answer } = z.object({ revision: z.number().int().min(1), answer: assessmentAnswerSchema }).strict().parse(raw);
    return this.exercises!.preview(id, blockId, req.currentUser!.organizationId, revision, answer);
  }

  @Post('lessons/:id/longread/exercises/finish')
  @Roles(...rolePolicies.assessmentAttemptsCreate)
  @CourseScope('param', 'id', 'lesson')
  finishExercises(@Param('id', ParseUUIDPipe) id: string, @Body() raw: unknown, @Req() req: AuthenticatedRequest) {
    const { version, assessmentId } = finishLongreadTestSchema.parse(raw);
    return this.exercises!.finish(id, req.currentUser!, version, assessmentId);
  }

  @Get('lessons/:id/longread')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  getDraft(@Param('id', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.longreadsService.getDraft(lessonId, request.currentUser!.organizationId);
  }

  @Post('lessons/:id/longread/embed/resolve')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  async resolveEmbed(@Param('id', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { input } = z.object({ input: z.string().trim().min(1).max(8192) }).strict().parse(body);
    await this.longreadsService.getDraft(lessonId, request.currentUser!.organizationId);
    return resolveLongreadEmbed(input);
  }

  @Post('lessons/:id/longread/link-preview')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  async linkPreview(@Param('id', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { url } = z.object({ url: z.string().trim().min(1).max(2048) }).strict().parse(body);
    await this.longreadsService.getDraft(lessonId, request.currentUser!.organizationId);
    return fetchLinkPreview(url);
  }

  @Put('lessons/:id/longread')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  saveDraft(@Param('id', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const input = saveLongreadSchema.parse(body);
    return this.longreadsService.saveDraft(lessonId, request.currentUser!.organizationId, input, request.currentUser!.id);
  }

  @Post('lessons/:id/longread/chapters/:chapterId/duplicate')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  duplicateChapter(
    @Param('id', ParseUUIDPipe) lessonId: string,
    @Param('chapterId', ParseUUIDPipe) chapterId: string,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const { revision } = duplicateChapterSchema.parse(body);
    return this.longreadsService.duplicateChapter(lessonId, chapterId, request.currentUser!.organizationId, revision, request.currentUser!.id);
  }

  @Get('lessons/:id/longread/publish-check')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  publishCheck(@Param('id', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.versions.publishCheck(lessonId, request.currentUser!.organizationId);
  }

  @Post('lessons/:id/longread/publish')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  publish(@Param('id', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    const { revision } = draftRevisionSchema.parse(body);
    return this.versions.publish(lessonId, request.currentUser!.organizationId, revision, request.currentUser!.id);
  }

  @Post('lessons/:id/longread/unpublish')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  unpublish(@Param('id', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.versions.unpublish(lessonId, request.currentUser!.organizationId, request.currentUser!.id);
  }

  @Get('lessons/:id/longread/versions')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  listVersions(@Param('id', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.versions.listVersions(lessonId, request.currentUser!.organizationId);
  }

  @Post('lessons/:id/longread/versions/:number/restore')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  restoreVersion(
    @Param('id', ParseUUIDPipe) lessonId: string,
    @Param('number', ParseIntPipe) number: number,
    @Body() body: unknown,
    @Req() request: AuthenticatedRequest,
  ) {
    const { revision } = draftRevisionSchema.parse(body);
    return this.versions.restoreVersion(lessonId, request.currentUser!.organizationId, number, revision, request.currentUser!.id);
  }

  /** The only longread read open to learners: published content only, never the draft. */
  @Get('lessons/:id/longread/published')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  readPublished(@Param('id', ParseUUIDPipe) lessonId: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const { chapter, language } = longreadReaderQuerySchema.parse(query);
    return this.reader.read(lessonId, request.currentUser!, chapter, language);
  }
  @Put('lessons/:id/longread/position')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  saveReadingPosition(@Param('id', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.reader.position(lessonId, request.currentUser!, longreadPositionSchema.parse(body));
  }

  /** PR 593: the reader's own bookmarks, notes and highlights in this lesson. Always the signed-in person's own. */
  @Get('lessons/:id/longread/marks')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  listMarks(@Param('id', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.marks!.list(lessonId, request.currentUser!);
  }

  @Put('lessons/:id/longread/marks/:blockId')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  async saveMark(@Param('id', ParseUUIDPipe) lessonId: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return { mark: await this.marks!.save(lessonId, request.currentUser!, blockId, longreadMarkInputSchema.parse(body)) };
  }

  @Delete('lessons/:id/longread/marks/:blockId')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  async deleteMark(@Param('id', ParseUUIDPipe) lessonId: string, @Param('blockId', ParseUUIDPipe) blockId: string, @Req() request: AuthenticatedRequest) {
    await this.marks!.remove(lessonId, request.currentUser!, blockId);
  }

  @Post('lessons/:id/longread/completion')
  @Roles(...rolePolicies.lessonsRead)
  @CourseScope('param', 'id', 'lesson')
  completeChapter(@Param('id', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.reader.complete(lessonId, request.currentUser!, longreadCompletionInputSchema.parse(body));
  }

  @Get('lessons/:id/longread/preview')
  @Roles(...rolePolicies.lessonsCreate)
  @CourseScope('param', 'id', 'lesson')
  preview(@Param('id', ParseUUIDPipe) lessonId: string, @Query() query: unknown, @Req() request: AuthenticatedRequest) {
    const parsed = longreadPreviewQuerySchema.parse(query);
    return this.reader.preview(lessonId, request.currentUser!.organizationId, parsed.chapterId, previewCheck(parsed));
  }

}
