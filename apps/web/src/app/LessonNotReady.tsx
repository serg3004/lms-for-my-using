import { useTranslation } from 'react-i18next';

import { PageState } from '../shared/ui.js';

type State = { status: 'loading' } | { status: 'unauthenticated' | 'error' | 'notFound'; message: string };

/** What the lesson page shows while the lesson is loading, or when it cannot be shown. */
export function LessonNotReady({ state }: { state: State }) {
  const { t } = useTranslation();
  if (state.status === 'loading') return <PageState message={t('lessonDetail.loading')} variant="loading" />;
  const signedOut = state.status === 'unauthenticated';
  return (
    <PageState
      title={t('lessonDetail.title')}
      message={state.message}
      variant="error"
      action={signedOut ? <a href="/login">{t('login.navLink')}</a> : <a href="/learn/courses">{t('courses.navLink')}</a>}
    />
  );
}
