import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { listPositionCourses, updatePositionCourse, type PositionCourseRequirement } from '../../shared/api/position-courses.js';
import { setPositionCourseList, type PositionOverview } from '../../shared/api/organizationWorkspace.js';
import { createPosition, updatePosition } from '../../shared/api/positions.js';
import { ApiClientError } from '../../shared/apiClient.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { CourseTerms, type Terms } from './CourseTerms.js';

export type PublishedCourse = { id: string; title: string };

type Draft = { title: string; code: string; description: string; courseIds: string[]; terms: Record<string, Terms> };

function draftOf(position: PositionOverview | null): Draft {
  return {
    title: position?.title ?? '',
    code: position?.code ?? '',
    description: position?.description ?? '',
    courseIds: position?.courses.map((course) => course.courseId) ?? [],
    terms: Object.fromEntries((position?.courses ?? []).map((course) => [course.courseId, { requirement: course.requirement as PositionCourseRequirement, dueDays: course.dueDays ? String(course.dueDays) : '' }])),
  };
}

/** A new position takes its name as the code, with a number when such a code is taken. */
async function createWithCode(organizationId: string, draft: Draft, attempt = 1): Promise<string> {
  const base = draft.code.trim() || draft.title.trim().slice(0, 55);
  try {
    const created = await createPosition({ organizationId, code: attempt > 1 ? `${base}-${attempt}` : base, title: draft.title.trim(), description: draft.description.trim() || undefined });
    return created.id;
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 409 && !draft.code.trim() && attempt < 20) return createWithCode(organizationId, draft, attempt + 1);
    throw error;
  }
}

/** Sends the requirement and the term of the courses whose values differ from the saved ones. */
async function saveTerms(positionId: string, draft: Draft) {
  const saved = await listPositionCourses({ positionId, status: 'active' });
  for (const row of saved) {
    const terms = draft.terms[row.courseId];
    if (!terms) continue;
    const dueDays = terms.dueDays.trim() ? Number(terms.dueDays) : null;
    if (terms.requirement !== row.requirement || dueDays !== row.dueDays) await updatePositionCourse(row.id, { requirement: terms.requirement, dueDays });
  }
}

/** Saves the name, the courses and their terms; a position that does not exist yet is created once. */
async function savePosition(existing: string | null, organizationId: string, draft: Draft, onCreated: (id: string) => void) {
  let id = existing;
  if (id) await updatePosition(id, { title: draft.title.trim(), code: draft.code.trim() || undefined, description: draft.description.trim() || null });
  else {
    id = await createWithCode(organizationId, draft);
    onCreated(id);
  }
  await setPositionCourseList(id, draft.courseIds);
  await saveTerms(id, draft);
}

/** The published courses with a mark on those the position gives. */
function CourseMarks({ courses, chosen, onChange }: { courses: PublishedCourse[]; chosen: string[]; onChange: (courseIds: string[]) => void }) {
  return (
    <div className="og-list">
      {courses.map((course) => (
        <label className="og-check" key={course.id}>
          <input checked={chosen.includes(course.id)} onChange={(event) => onChange(event.target.checked ? [...chosen, course.id] : chosen.filter((id) => id !== course.id))} type="checkbox" />
          <span>{course.title}</span>
        </label>
      ))}
    </div>
  );
}

/** The code, the description, the terms of the courses and the archive of an existing position. */
function Extras({ draft, courses, change, onArchive }: { draft: Draft; courses: PublishedCourse[]; change: (next: Partial<Draft>) => void; onArchive: () => void }) {
  const { t } = useTranslation();
  return (
    <div className="og-body" style={{ padding: 0 }}>
      <label className="og-field">{t('org.more.code')}<input maxLength={60} onChange={(event) => change({ code: event.target.value })} value={draft.code} /></label>
      <RichTextField label={t('org.more.description')} maxLength={1000} onChange={(description) => change({ description })} value={draft.description} />
      <CourseTerms courseIds={draft.courseIds} courses={courses} onChange={(terms) => change({ terms })} terms={draft.terms} />
      <div><Button onClick={onArchive} size="sm" type="button" variant="secondary">{t('org.more.archive')}</Button></div>
    </div>
  );
}

/** «Новая должность» and «Курсы должности»: the name and the courses given with the position. */
export function PositionDialog({ position, organizationId, courses, onClose, onSaved, onArchive }: {
  position: PositionOverview | null;
  organizationId: string;
  courses: PublishedCourse[];
  onClose: () => void;
  onSaved: () => void;
  onArchive: (position: PositionOverview) => void;
}) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(() => draftOf(position));
  const [problem, setProblem] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const change = (next: Partial<Draft>) => setDraft((current) => ({ ...current, ...next }));

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft.title.trim()) { setProblem(t('org.pos.nameRequired')); return; }
    setBusy(true);
    setProblem(null);
    try {
      await savePosition(position?.id ?? createdId, organizationId, draft, setCreatedId);
      onSaved();
    } catch (error) {
      setProblem(error instanceof ApiClientError && error.status === 409 ? t('admin.positions.codeExists', 'A position with this code already exists.') : t('admin.positions.saveError', 'Unable to save the position.'));
      setBusy(false);
    }
  }

  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
        <Button disabled={busy} form="org-position" type="submit">{t('org.card.save')}</Button>
      </>}
      onClose={onClose}
      open
      title={position ? t('org.pos.windowEdit') : t('org.pos.add')}
    >
      <form className="og-body og-flow" id="org-position" noValidate onSubmit={(event) => { void save(event); }} style={{ padding: 0 }}>
        <label className="og-field og-lbl">{t('org.card.name')}<input maxLength={160} onChange={(event) => change({ title: event.target.value })} placeholder={t('org.pos.namePlaceholder')} value={draft.title} /></label>
        <h3 className="og-sub">{t('org.pos.courses')}</h3>
        <CourseMarks chosen={draft.courseIds} courses={courses} onChange={(courseIds) => change({ courseIds })} />
        {position ? (
          <details className="og-more">
            <summary>{t('org.more.title')}</summary>
            <Extras change={change} courses={courses} draft={draft} onArchive={() => onArchive(position)} />
          </details>
        ) : null}
        {problem ? <p className="rp-note rp-note--error" role="alert">{problem}</p> : null}
      </form>
    </WindowFrame>
  );
}
