import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { Avatar, Button } from '../../shared/ui.js';
import { excerpt, waitingDays, type ReviewRow } from './model.js';
import { reviewAbout, reviewDate } from './reviewText.js';

export function ReviewAvatar({ row }: { row: ReviewRow }) {
  const [first = '', last] = row.initials ? [row.initials.first, row.initials.last] : row.person.split(' ');
  return <span aria-hidden="true" className="rv-av"><Avatar firstName={first} lastName={last} /></span>;
}

/** The verdict of a reviewed work: the score of an answer or a checklist, the comment under it. */
function Verdict({ row }: { row: ReviewRow }) {
  const { t } = useTranslation();
  if (row.state !== 'reviewed') return null;
  if (row.source === 'checklist') {
    return row.percentage == null ? null : <p><b>{row.percentage}%</b> · {row.passed ? t('admin.reviews.passed', 'Passed') : t('admin.reviews.notPassed', 'Not passed')}</p>;
  }
  if (row.score === undefined && !row.comment) return null;
  return <p><b>{t('admin.reviews.scoreLine', 'Score: {{score}} of {{max}}', { score: row.score ?? 0, max: row.maxScore ?? 0 })}</b>{row.comment ? ` · ${excerpt(row.comment, 120)}` : ''}</p>;
}

function Outcome({ row, onCheck }: { row: ReviewRow; onCheck: (row: ReviewRow) => void }) {
  const { t } = useTranslation();
  if (row.state === 'reviewed') {
    const back = row.decision === 'returned';
    return <span className={`as-badge as-badge--${back ? 'progress' : 'done'}`}>{back ? t('admin.reviews.returnedMark', 'Sent back') : t('admin.reviews.accepted', 'Accepted')}</span>;
  }
  if (row.source === 'checklist') return <Link className="ds-button ds-button--primary ds-button--sm" to="/instructor/checklists">{t('admin.reviews.check', 'Check')}</Link>;
  return <Button disabled={!row.canReview} onClick={() => onCheck(row)} size="sm" type="button" variant="primary">{t('admin.reviews.check', 'Check')}</Button>;
}

/** The works as cards: who, what, the text, when, and the button or the verdict. */
export function ReviewCards({ rows, onCheck }: { rows: ReviewRow[]; onCheck: (row: ReviewRow) => void }) {
  const { t, i18n } = useTranslation();
  const now = Date.now();
  return (
    <ul className="rv-list">
      {rows.map((row) => {
        const days = row.state === 'pending' ? waitingDays(row.at, now) : 0;
        const person = row.person || t('admin.reviews.unknownPerson', 'Unknown learner');
        return (
          <li className="rv-card" key={row.key}>
            <span className="rv-card__who">
              <ReviewAvatar row={row} />
              <span><b>{person}</b><small>{reviewAbout(row, t)}</small></span>
            </span>
            {row.text ? <p>{excerpt(row.text)}</p> : null}
            {row.fileName && !row.text ? <p>{row.fileName}</p> : null}
            <Verdict row={row} />
            <span className="rv-card__foot">
              <small title={days > 0 ? t('admin.reviews.waiting', 'waiting {{days}} d.', { days }) : undefined}>{reviewDate(row.at, i18n.language)}</small>
              <Outcome onCheck={onCheck} row={row} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}
