import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listCourses } from '../../shared/api/courses.js';
import { assignCompetencyGaps, deleteCompetency, getCompetencies, getCompetencyGaps, setCompetencyLevel, type Competency } from '../../shared/api/org-structure-admin.js';
import { listPositions } from '../../shared/api/positions.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import { CompetencyDialog, type CompetencyDraft } from './CompetencyDialog.js';
import { nextCompetencyLevel } from './competencyLevel.js';
import { useOrg } from './orgContext.js';

const GAPS_SHOWN = 25;

async function loadCompetencies() {
  const [overview, gaps, positions, courses] = await Promise.all([
    getCompetencies(),
    getCompetencyGaps(),
    listPositions({ pageSize: 100, status: 'active' }),
    listCourses({ pageSize: 100 }),
  ]);
  return { ...overview, gaps, positions: positions.items, courses: courses.items.filter((course) => course.status === 'published') };
}

type Data = Awaited<ReturnType<typeof loadCompetencies>>;
type Run = (change: () => Promise<unknown>, done?: string) => Promise<void>;

function Matrix({ data, run }: { data: Data; run: Run }) {
  const { t } = useTranslation();
  const levelName = (level: number) => t(`admin.competencies.levels.${level}`, String(level));
  const levelOf = (positionId: string, competencyId: string) => data.requirements.find((row) => row.positionId === positionId && row.competencyId === competencyId)?.level ?? 0;
  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{t('admin.competencies.matrixTitle', 'Required level by position')}</h2><small>{t('admin.competencies.matrixSubtitle', 'Press a cell to change the level.')}</small></div></header>
      <div aria-label={t('admin.competencies.matrixTitle', 'Required level by position')} className="admin-table-wrap" role="region" tabIndex={0}>
        <table className="rp-table">
          <thead><tr><th scope="col">{t('admin.competencies.position', 'Position')}</th>{data.competencies.map((competency) => <th key={competency.id} scope="col">{competency.name}</th>)}</tr></thead>
          <tbody>
            {data.positions.map((position) => (
              <tr key={position.id}>
                <th scope="row">{position.title}</th>
                {data.competencies.map((competency) => {
                  const level = levelOf(position.id, competency.id);
                  return (
                    <td key={competency.id}>
                      <button
                        aria-label={t('admin.competencies.cellLabel', '{{position}}, {{competency}}: {{level}}', { position: position.title, competency: competency.name, level: levelName(level) })}
                        className={`og-level og-level--${level}`}
                        onClick={() => { void run(() => setCompetencyLevel(competency.id, position.id, nextCompetencyLevel(level))); }}
                        type="button"
                      >
                        {levelName(level)}
                      </button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Gaps({ data, run }: { data: Data; run: Run }) {
  const { t } = useTranslation();
  const levelName = (level: number) => t(`admin.competencies.levels.${level}`, String(level)).toLowerCase();
  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{t('admin.competencies.gapsTitle', 'Employee gaps')}</h2><small>{t('admin.competencies.gapsSubtitle', 'The level reached through courses is below what the position needs.')}</small></div></header>
      {data.gaps.length === 0 ? <p className="og-empty">{t('admin.competencies.noGaps', 'No gaps: everyone matches their position.')}</p> : (
        <ul className="og-people og-pad">
          {data.gaps.slice(0, GAPS_SHOWN).map((gap) => (
            <li key={gap.userId}>
              <div>
                <b>{gap.name}</b>
                <small>{gap.position}: {gap.missing.map((item) => t('admin.competencies.gapItem', '{{name}} — needs {{required}}, now {{current}}', { name: item.name, required: levelName(item.required), current: levelName(item.current) })).join('; ')}</small>
              </div>
              <Button onClick={() => { void run(async () => { await assignCompetencyGaps(gap.userId); }, t('org.comp.assigned')); }} size="sm" type="button">{t('admin.competencies.assign', 'Assign courses')}</Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** The list is still loading (no message) or could not be loaded. */
function LoadNote({ message }: { message: string | null }) {
  const { t } = useTranslation();
  return <p className="og-empty" role={message === null ? 'status' : 'alert'}>{message ?? t('admin.competencies.loading', 'Loading…')}</p>;
}

/** «Компетенции»: what a person must be able to do, the level every position needs and who lacks it. */
export function CompetencyTab({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const { state, refresh } = useAsyncData(loadCompetencies, [], { unauthenticated: t('admin.competencies.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.competencies.loadError', 'Unable to load competencies.') });
  const [editing, setEditing] = useState<CompetencyDraft | null>(null);
  const reload = () => { void refresh(); onChanged(); };
  const run: Run = async (change, done) => { if (await act(change, done)) reload(); };

  const data = state.status === 'loaded' ? state.data : null;
  const chip = (competency: Competency) => (
    <span className="og-chip" key={competency.id}>
      {competency.name}
      <button aria-label={t('org.comp.editOne', { name: competency.name })} onClick={() => setEditing({ id: competency.id, name: competency.name, courseIds: [...competency.courseIds] })} type="button"><LineIcon name="pen" size={14} /></button>
      <button aria-label={t('org.comp.removeOne', { name: competency.name })} onClick={() => { void run(() => deleteCompetency(competency.id)); }} type="button"><LineIcon name="x" size={14} /></button>
    </span>
  );

  return (
    <div className="og-stack">
      <section className="hd-card">
        <header className="og-head">
          <div><h2>{t('admin.competencies.listTitle', 'Competencies')}</h2><small>{t('admin.competencies.listSubtitle', 'What an employee should be able to do, and which courses give it.')}</small></div>
          <Button onClick={() => setEditing({ name: '', courseIds: [] })} size="sm" type="button"><LineIcon name="plus" size={15} />{t('admin.competencies.add', 'New competency')}</Button>
        </header>
        {state.status === 'loaded' ? null : <LoadNote message={state.status === 'loading' ? null : state.message} />}
        {data && data.competencies.length === 0 ? <p className="og-empty">{t('admin.competencies.empty', 'Add the first competency.')}</p> : null}
        {data && data.competencies.length > 0 ? <div className="og-chips og-pad">{data.competencies.map(chip)}</div> : null}
      </section>
      {data && data.competencies.length > 0 && data.positions.length > 0 ? <Matrix data={data} run={run} /> : null}
      {data && data.competencies.length > 0 ? <Gaps data={data} run={run} /> : null}
      {editing ? <CompetencyDialog competency={editing} courses={data?.courses ?? []} onClose={() => setEditing(null)} onSaved={reload} /> : null}
    </div>
  );
}
