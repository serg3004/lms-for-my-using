import { useTranslation } from 'react-i18next';

import type { AttemptAnswerResult } from '../../shared/api/types.js';
import { topicResults } from './topics.js';

/** Stage 28.11: how each topic of the test went, the weakest first. Nothing without topics. */
export function TopicSummary({ answers }: { answers: AttemptAnswerResult[] }) {
  const { t } = useTranslation();
  const topics = topicResults(answers.map((answer) => ({ topic: answer.question.topic, right: answer.isCorrect })));
  if (!topics.length) return null;
  return <section className="learner-quiz__breakdown">
    <h2>{t('assessments.topics.title')}</h2>
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 10 }}>
      {topics.map((item) => <li key={item.topic}>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8 }}>
          <span style={{ overflowWrap: 'anywhere' }}>{item.topic}{item.weak && <strong style={{ color: 'var(--color-danger)' }}> · {t('assessments.topics.weak')}</strong>}</span>
          <span>{t('assessments.topics.right', { right: item.right, total: item.total })}</span>
        </div>
        <progress max={item.total} value={item.right} aria-label={item.topic} style={{ width: '100%' }} />
      </li>)}
    </ul>
  </section>;
}
