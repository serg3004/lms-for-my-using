import { lazy } from 'react';
import { Navigate, Outlet, Route, useParams } from 'react-router-dom';

import { NotFoundPage } from '../NotFoundPage.js';

const ChecklistAnswerSetsPage = lazy(() => import('../ChecklistAnswerSetsPage.js').then((m) => ({ default: m.ChecklistAnswerSetsPage })));

const ChecklistScalesPage = lazy(() => import('../ChecklistScalesPage.js').then((m) => ({ default: m.ChecklistScalesPage })));

const LongreadAnalyticsPage = lazy(() => import('../LongreadAnalyticsPage.js').then((m) => ({ default: m.LongreadAnalyticsPage })));
const LongreadEditorPage = lazy(() => import('../LongreadEditorPage.js').then((m) => ({ default: m.LongreadEditorPage })));

const InstructorCourseAnalyticsPage = lazy(() => import('../CourseAnalyticsPages.js').then((m) => ({ default: m.InstructorCourseAnalyticsPage })));
const InstructorDashboardPage = lazy(() => import('../InstructorDashboardPage.js').then((m) => ({ default: m.InstructorDashboardPage })));
const InstructorCoursesPage = lazy(() => import('../InstructorCoursesPage.js').then((m) => ({ default: m.InstructorCoursesPage })));
const InstructorCourseFormPage = lazy(() => import('../InstructorCourseFormPage.js').then((m) => ({ default: m.InstructorCourseFormPage })));
const InstructorCourseStudentsPage = lazy(() => import('../InstructorCourseStudentsPage.js').then((m) => ({ default: m.InstructorCourseStudentsPage })));
const InstructorReviewsPage = lazy(() => import('../ReviewQueuePage.js').then((m) => ({ default: m.InstructorReviewsPage })));
const InstructorChecklistReviewsPage = lazy(() => import('../InstructorChecklistReviewsPage.js').then((m) => ({ default: m.InstructorChecklistReviewsPage })));
const InstructorChecklistSessionsPage = lazy(() => import('../InstructorChecklistSessionsPage.js').then((m) => ({ default: m.InstructorChecklistSessionsPage })));
const AllSessionsPage = lazy(() => import('../AdminChecklistSessionsPage.js').then((m) => ({ default: () => <m.AdminChecklistSessionsPage variant="observer" /> })));
const SessionReportPage = lazy(() => import('../AdminChecklistSessionReportPage.js').then((m) => ({ default: () => <m.AdminChecklistSessionReportPage variant="observer" /> })));
const LibraryPage = lazy(() => import('../AdminChecklistsPage.js').then((m) => ({ default: () => <m.AdminChecklistsPage variant="observer" /> })));
const SheetAnalyticsPage = lazy(() => import('../SheetAnalyticsPage.js').then((m) => ({ default: m.ObserverSheetAnalyticsPage })));
const AnalyticsPage = lazy(() => import('../ObserverChecklistAnalyticsPage.js').then((m) => ({ default: m.ObserverChecklistAnalyticsPage })));
const InstructorChecklistSessionConductPage = lazy(() => import('../InstructorChecklistSessionConductPage.js').then((m) => ({ default: m.InstructorChecklistSessionConductPage })));

function CourseEditRoute() { const { courseId } = useParams(); return courseId ? <InstructorCourseFormPage mode="edit" courseId={courseId} /> : <NotFoundPage />; }
function CourseStudentsRoute() { const { courseId } = useParams(); return courseId ? <InstructorCourseStudentsPage courseId={courseId} /> : <NotFoundPage />; }
function ConductSessionRoute() { const { sessionId } = useParams(); return sessionId ? <InstructorChecklistSessionConductPage sessionId={sessionId} /> : <NotFoundPage />; }

export function InstructorRoutes() {
  return (
    <Route path="/instructor" element={<Outlet />}>
      <Route path="checklists/answer-sets" element={<ChecklistAnswerSetsPage observer />} />
      <Route path="checklists/answer-sets/:setId" element={<ChecklistAnswerSetsPage observer />} />
      <Route path="checklists/scales" element={<ChecklistScalesPage observer />} />
      <Route path="checklists/scales/:scaleId" element={<ChecklistScalesPage observer />} />
      <Route index element={<Navigate replace to="/instructor/dashboard" />} />
      <Route path="dashboard" element={<InstructorDashboardPage />} />
      <Route path="lessons/:id/longread" element={<LongreadEditorPage />} />
      <Route path="longreads/:id" element={<LongreadEditorPage />} />
      <Route path="longreads/:id/analytics" element={<LongreadAnalyticsPage />} />
      <Route path="courses" element={<InstructorCoursesPage />} />
      <Route path="courses/analytics/*" element={<InstructorCourseAnalyticsPage />} />
      <Route path="courses/new" element={<InstructorCourseFormPage mode="create" />} />
      <Route path="courses/:courseId/edit" element={<CourseEditRoute />} />
      <Route path="courses/:courseId/students" element={<CourseStudentsRoute />} />
      <Route path="reviews" element={<InstructorReviewsPage />} />
      <Route path="checklists" element={<InstructorChecklistReviewsPage />} />
      <Route path="checklists/analytics" element={<AnalyticsPage />} />
      <Route path="checklists/sheet-analytics" element={<SheetAnalyticsPage />} />
      <Route path="checklists/sheet-analytics/:checklistId" element={<SheetAnalyticsPage />} />
      <Route path="checklists/library" element={<LibraryPage />} />
      <Route path="checklists/sessions" element={<InstructorChecklistSessionsPage />} />
      <Route path="checklists/sessions/all" element={<AllSessionsPage />} />
      <Route path="checklists/sessions/all/:id" element={<SessionReportPage />} />
      <Route path="checklists/sessions/:sessionId" element={<ConductSessionRoute />} />
    </Route>
  );
}
