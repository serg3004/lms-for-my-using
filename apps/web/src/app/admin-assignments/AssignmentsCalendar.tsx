import { useTranslation } from 'react-i18next';

import { calendarDays, dayKey, type AssignmentRow } from './model.js';

type Props = {
  rows: AssignmentRow[];
  /** Months from the current one (0 = this month). */
  monthOffset: number;
  onMonth: (offset: number) => void;
  pickedDay: string;
  onPick: (day: string) => void;
};

/** Stage 27.10: a month of due dates; a day shows how many assignments are overdue, still open and finished, and picking it filters the list. */
export function AssignmentsCalendar({ rows, monthOffset, onMonth, pickedDay, onPick }: Props) {
  const { t, i18n } = useTranslation();
  const base = new Date();
  base.setDate(1);
  base.setMonth(base.getMonth() + monthOffset);
  const year = base.getFullYear();
  const month = base.getMonth();
  const lead = (base.getDay() + 6) % 7;
  const days = calendarDays(rows, year, month);
  const today = dayKey(new Date());
  const monday = new Date(2024, 0, 1);
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(i18n.language, { weekday: 'short' }).format(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + index)));

  return (
    <section aria-label={t('admin.assignmentsView.calendarLabel', 'Due dates calendar')} className="as-cal">
      <header className="as-cal__head">
        <h3>{new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(base)}</h3>
        <span className="as-cal__nav">
          <button aria-label={t('admin.assignmentsView.prevMonth', 'Previous month')} className="ds-button ds-button--secondary ds-button--sm" onClick={() => onMonth(monthOffset - 1)} type="button">‹</button>
          <button className="ds-button ds-button--secondary ds-button--sm" onClick={() => onMonth(0)} type="button">{t('admin.assignmentsView.today', 'Today')}</button>
          <button aria-label={t('admin.assignmentsView.nextMonth', 'Next month')} className="ds-button ds-button--secondary ds-button--sm" onClick={() => onMonth(monthOffset + 1)} type="button">›</button>
        </span>
      </header>
      <div className="as-cal__grid">
        {weekdays.map((name) => <span className="as-cal__dow" key={name}>{name}</span>)}
        {Array.from({ length: lead }, (_, index) => <span key={`lead-${index}`} />)}
        {days.map((day) => {
          const total = day.overdue + day.open + day.done;
          return (
            <button
              aria-label={t('admin.assignmentsView.calendarDay', '{{day}}: {{n}} assignments', { day: day.day, n: total })}
              aria-pressed={pickedDay === day.key}
              className={`as-cal__day${day.key === today ? ' as-cal__day--today' : ''}${pickedDay === day.key ? ' as-cal__day--on' : ''}`}
              key={day.key}
              onClick={() => onPick(pickedDay === day.key ? '' : day.key)}
              type="button"
            >
              <b>{day.day}</b>
              {day.overdue > 0 && <i className="as-cal__bad">{t('admin.assignmentsView.calOverdue', '{{n}} overdue', { n: day.overdue })}</i>}
              {day.open > 0 && <i>{t('admin.assignmentsView.calOpen', '{{n}} due', { n: day.open })}</i>}
              {day.done > 0 && <i className="as-cal__ok">{t('admin.assignmentsView.calDone', '{{n}} done', { n: day.done })}</i>}
            </button>
          );
        })}
      </div>
      {!pickedDay && <p className="as-cal__hint">{t('admin.assignmentsView.calendarHint', 'Pick a day to see who has to finish a course then.')}</p>}
    </section>
  );
}
