import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Put, Req, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import type { AuthenticatedRequest } from '../auth/public.js';
import { courseRatingSchema, lessonAnswerSchema, lessonQuestionSchema } from './course-feedback.schemas.js';
import { CourseFeedbackService } from './course-feedback.service.js';

/** Stage 28.10: marks of courses and questions about lessons. */
@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class CourseFeedbackController {
  constructor(private readonly feedback: CourseFeedbackService) {}

  @Get('courses/:courseId/rating')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.coursesRead)
  rating(@Param('courseId', ParseUUIDPipe) courseId: string, @Req() request: AuthenticatedRequest) {
    return this.feedback.rating(courseId, request.currentUser!);
  }

  @Put('courses/:courseId/rating')
  @Roles(...rolePolicies.coursesRead)
  rate(@Param('courseId', ParseUUIDPipe) courseId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.feedback.rate(courseId, request.currentUser!, courseRatingSchema.parse(body));
  }

  @Get('courses/:courseId/feedback')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.coursesCreate)
  overview(@Param('courseId', ParseUUIDPipe) courseId: string, @Req() request: AuthenticatedRequest) {
    return this.feedback.overview(courseId, request.currentUser!);
  }

  @Get('lessons/:lessonId/questions')
  @Header('Cache-Control', 'private, no-store')
  @Roles(...rolePolicies.coursesRead)
  questions(@Param('lessonId', ParseUUIDPipe) lessonId: string, @Req() request: AuthenticatedRequest) {
    return this.feedback.questions(lessonId, request.currentUser!);
  }

  @Post('lessons/:lessonId/questions')
  @Roles(...rolePolicies.coursesRead)
  ask(@Param('lessonId', ParseUUIDPipe) lessonId: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.feedback.ask(lessonId, request.currentUser!, lessonQuestionSchema.parse(body).question);
  }

  @Put('lesson-questions/:id/answer')
  @Roles(...rolePolicies.coursesCreate)
  answer(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() request: AuthenticatedRequest) {
    return this.feedback.answer(id, request.currentUser!, lessonAnswerSchema.parse(body).answer);
  }
}
