import { useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { AdminPageLayout } from '../../shared/adminPage.js';
import { apiRequest } from '../../shared/apiClient.js';
import { PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import type { EditorDocument } from './editorModel.js';
import { TestEditor } from './editor/TestEditor.js';
import { tabs } from './editor/useTestEditor.js';
import { listPath } from './editor/useTestSaving.js';
import './assessmentFonts.css';
import './assessmentEditor.css';
import './assessmentSkin.css';

export function AssessmentEditorPage() {
  const { assessmentId } = useParams();
  const [params] = useSearchParams();
  const { t } = useTranslation();
  const { state } = useAsyncData(
    (signal) => assessmentId ? apiRequest<EditorDocument>(`/assessments/${assessmentId}/editor`, { signal }) : Promise.resolve(null),
    [assessmentId],
    { unauthenticated: t('admin.assessmentBuilder.sessionExpired'), error: t('admin.assessmentBuilder.loadError') },
  );
  const targetTab = tabs.find((tab) => tab === params.get('tab')) ?? (assessmentId ? 'questions' : 'main');
  const listLink = `${listPath}${params.get('list') ? `?${params.get('list')}` : ''}`;
  const ready = state.status === 'loaded' && (assessmentId ? state.data?.assessment.id === assessmentId : state.data === null);
  const loading = state.status === 'loading' || state.status === 'loaded';
  return <AdminPageLayout brandLabel={t('admin.navLink')} sidebarLabel={t('admin.navLink')}
    navItems={[{ label: t('admin.assessmentBuilder.title'), href: listLink, isCurrent: true }]}>
    {ready ? <TestEditor key={assessmentId ?? 'new'} initial={state.data} initialTab={targetTab} listLink={listLink} />
      : <PageState variant={loading ? 'loading' : 'error'}
        message={loading ? t('admin.assessmentBuilder.loading') : t('admin.assessmentBuilder.loadError')} />}
  </AdminPageLayout>;
}
