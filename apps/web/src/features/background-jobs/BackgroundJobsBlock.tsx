import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { discardBackgroundJob, getBackgroundJobs, retryBackgroundJob, type BackgroundJobsOverview, type ProblemJob } from '../../shared/api/backgroundJobs.js';
import { formatDate } from '../../shared/formatDate.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { StorageCheck } from './StorageCheck.js';

const nameKey = (name: string) => `jobsPanel.names.${name.replace(/\./g, '_')}`;
const when = (value: string | null) => (value ? `${formatDate(value, undefined, { dateStyle: 'short' })} ${formatDate(value, undefined, { timeStyle: 'short' })}` : '—');

function JobRow({ job, busy, onRetry, onDiscard }: { job: ProblemJob; busy: boolean; onRetry: () => void; onDiscard: () => void }) {
  const { t } = useTranslation();
  const [sure, setSure] = useState(false);
  return (
    <tr>
      <td><b>{t(nameKey(job.name), job.name)}</b>{job.requestId ? <small> {t('jobsPanel.request', { id: job.requestId })}</small> : null}</td>
      <td>{t(`jobsPanel.reasons.${job.reason}`)}</td>
      <td>{job.attempts}</td>
      <td>{when(job.failedAt)}</td>
      <td>
        <span className="au-who">
          <button className="admin-btn admin-btn--secondary" disabled={busy} onClick={onRetry} type="button">{t('jobsPanel.retry')}</button>
          <button className="admin-btn admin-btn--secondary" disabled={busy} onBlur={() => setSure(false)} onClick={() => (sure ? onDiscard() : setSure(true))} type="button">{t(sure ? 'jobsPanel.discardSure' : 'jobsPanel.discard')}</button>
        </span>
      </td>
    </tr>
  );
}

/** How far the queue is behind, in one line. */
function QueueState({ data }: { data: BackgroundJobsOverview }) {
  const { t } = useTranslation();
  const { queue, outbox } = data;
  if (queue.status !== 'ok') return <p className="au-shown">{t(`jobsPanel.${queue.status}`)}</p>;
  return (
    <p className="au-shown">
      {t('jobsPanel.queue', { waiting: queue.waiting + queue.delayed, active: queue.active, seconds: queue.oldestWaitingSeconds })}
      {' '}{t('jobsPanel.unsent', { pending: outbox.pending, seconds: outbox.oldestSeconds })}
    </p>
  );
}

/** Stage 28.20: failed background work beside the journal, where running it again is recorded. */
export function BackgroundJobsBlock({ onChange }: { onChange: () => void }) {
  const { t } = useTranslation();
  const { state, refresh } = useAsyncData(() => getBackgroundJobs(), [], { unauthenticated: t('jobsPanel.loadError'), error: t('jobsPanel.loadError') });
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  async function run(action: (job: ProblemJob) => Promise<unknown>, job: ProblemJob) {
    setBusy(true);
    setFailed(false);
    try {
      await action(job);
      onChange();
    } catch {
      setFailed(true);
    }
    await refresh();
    setBusy(false);
  }

  if (state.status === 'loading') return null;
  if (state.status !== 'loaded') return <p className="rp-note rp-note--error" role="alert">{t('jobsPanel.loadError')}</p>;
  const { data } = state;
  const count = data.items.length;

  return (
    <details open={count > 0 || undefined}>
      <summary><b>{t('jobsPanel.title')}</b> · {count ? t('jobsPanel.failedCount', { count }) : t('jobsPanel.none')}</summary>
      <QueueState data={data} />
      {failed ? <p className="rp-note rp-note--error" role="alert">{t('jobsPanel.actionError')}</p> : null}
      {count ? (
        <div aria-label={t('jobsPanel.title')} className="au-table" role="region" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">{t('jobsPanel.columns.job')}</th>
                <th scope="col">{t('jobsPanel.columns.reason')}</th>
                <th scope="col">{t('jobsPanel.columns.attempts')}</th>
                <th scope="col">{t('jobsPanel.columns.when')}</th>
                <th scope="col">{t('jobsPanel.columns.actions')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((job) => (
                <JobRow busy={busy} job={job} key={`${job.source}:${job.id}`} onDiscard={() => void run(discardBackgroundJob, job)} onRetry={() => void run(retryBackgroundJob, job)} />
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <StorageCheck />
    </details>
  );
}
