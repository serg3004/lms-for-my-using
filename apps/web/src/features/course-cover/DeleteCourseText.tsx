import { Trans } from 'react-i18next';

type Course = { title: string; _count: { lessons: number }; stats?: { assigned: number } | null | undefined };

/** What deleting a course takes with it (reference «Удалить курс»). */
export function DeleteCourseText({ course }: { course: Course | undefined }) {
  return <Trans components={{ b: <b /> }} i18nKey="learn.courses.deleteText" values={{ title: course?.title ?? '', lessons: course?._count.lessons ?? 0, assigned: course?.stats?.assigned ?? 0 }} />;
}
