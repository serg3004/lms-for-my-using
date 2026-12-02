import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { enrollLongread, listLongreadCatalog } from '../../shared/api/longreads.js';
import { Button, PageState } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';

export function LongreadCatalog({ onEnrolled }: { onEnrolled: () => Promise<void> }) {
  const { t } = useTranslation();
  const [busy, setBusy] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ text: string; error: boolean } | null>(null);
  const error = t('longreadAccess.error');
  const { state, reload, mutate } = useAsyncData((signal) => listLongreadCatalog(signal), [error], { unauthenticated: error, error });

  async function enroll(id: string, title: string) {
    setFeedback(null);
    setBusy(id);
    try {
      await enrollLongread(id);
      mutate((catalog) => catalog.filter((entry) => entry.id !== id));
      await onEnrolled();
      setFeedback({ text: t('longreadAccess.enrolled', { title }), error: false });
    } catch {
      setFeedback({ text: error, error: true });
    } finally {
      setBusy(null);
    }
  }

  if (state.status === 'loading') return <PageState message={t('materials.loading')} variant="loading" />;
  if (state.status !== 'loaded') return <PageState message={state.message} variant="error"
    action={<Button type="button" variant="secondary" onClick={() => void reload()}>{t('longreadAccess.retry')}</Button>} />;
  return <>
    {state.data.length ? <ul>{state.data.map((item) => <li key={item.id}>
      <h3>{item.title}</h3>
      {item.catalogCoverUrl && <img src={item.catalogCoverUrl} width={160} height={90} style={{ maxWidth: '100%', objectFit: 'cover' }} alt="" referrerPolicy="no-referrer" loading="lazy" />}
      {item.catalogDescription && <p>{item.catalogDescription}</p>}
      <p>{t('longreadAccess.deadline', { count: item.catalogDueDays })}</p>
      <Button type="button" variant="secondary" disabled={busy !== null} onClick={() => void enroll(item.id, item.title)}>{t('longreadAccess.enroll')}</Button>
    </li>)}</ul> : <p>{t('longreadAccess.catalogEmpty')}</p>}
    {feedback && <p role={feedback.error ? 'alert' : 'status'}>{feedback.text}</p>}
  </>;
}
