import { useTranslation } from 'react-i18next';
import { formatDate } from '../../../shared/formatDate.js';
import type { EditorDocument } from '../editorModel.js';

/** Where the test stands now: courses, lessons, longreads and direct assignments. */
export function TestUsage({ document }: { document: EditorDocument }) {
  const { t } = useTranslation();
  if (!document.placements.length && !document.assignments.length) return <p>{t('admin.assessmentBuilder.editor.noUsage')}</p>;
  return <div className="assessment-usage-wrap"><table className="assessment-usage">
    <thead><tr><th scope="col">{t('admin.assessmentBuilder.editor.usageWhere')}</th><th scope="col">{t('admin.assessmentBuilder.editor.usageType')}</th><th scope="col">{t('admin.assessmentBuilder.editor.usageDue')}</th></tr></thead>
    <tbody>
      {document.placements.map((placement) => <tr key={placement.id}>
        <td>{[placement.course?.title, placement.lesson?.title].filter(Boolean).join(' / ')}</td>
        <td>{t(`admin.assessmentBuilder.editor.${placement.longreadBlockId ? 'longread' : placement.lesson ? 'lesson' : 'course'}`)}</td>
        <td>—</td>
      </tr>)}
      {document.assignments.map(({ userId, user, dueAt }) => <tr key={userId}>
        <td>{user.firstName} {user.lastName}</td>
        <td>{t('admin.assessmentBuilder.editor.assignment')}</td>
        <td>{formatDate(dueAt)}</td>
      </tr>)}
    </tbody>
  </table></div>;
}
