import { lazy, Suspense } from 'react';
import { useTranslation } from 'react-i18next';

import { getLongreadAccess, longreadTarget, openLongreadLink } from '../shared/api/longreads.js';
import { PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const LongreadLessonReader = lazy(() => import('../features/longread-reader/LongreadLessonReader.js'));

/**
 * PR 552: a longread read on its own. A person opens it from "My materials" (it was given to them), or by its link or QR
 * code (`?token=`): opening the link while signed in lets them read it until the link is renewed or revoked.
 */
export function LearnerLongreadPage({ longreadId, token }: { longreadId: string; token?: string }) {
  const { t } = useTranslation();
  const unavailable = t('materials.longreadUnavailable');
  const { state } = useAsyncData(
    () => token ? openLongreadLink(longreadId, token) : getLongreadAccess(longreadId),
    [longreadId, token], { unauthenticated: t('materials.sessionExpired'), error: unavailable, notFound: unavailable },
  );
  if (state.status === 'loading') return <PageState message={t('longreadReader.loading')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState title={t('materials.title')} message={state.message} variant="error" action={<a href="/learn/materials">{t('materials.back')}</a>} />;
  return <Suspense fallback={<PageState message={t('longreadReader.loading')} variant="loading" />}>
    <LongreadLessonReader key={longreadId} lessonId={longreadTarget(longreadId)} title={state.data.title} back={{ href: '/learn/materials', label: t('materials.back') }} />
  </Suspense>;
}
