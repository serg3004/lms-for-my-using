import { useTranslation } from 'react-i18next';

import type { Task, TaskStatus } from '../../features/task-library/taskTypes.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { useRights } from '../../shared/rights.js';
import { Menu } from '../../shared/ui.js';

type Actions = { onEdit: () => void; onDuplicate: () => void; onStatus: (next: TaskStatus) => void; onMove?: (() => void) | undefined; onDelete: () => void };

/** The items of the «⋯» menu of a task: changing and deleting are two rights of the screen «Роли и права». */
export function TaskMenu({ task, onEdit, onDuplicate, onStatus, onMove, onDelete }: Actions & { task: Task }) {
  const { t } = useTranslation();
  const rights = useRights();
  return (
    <Menu align="end" ariaLabel={`${t('learn.task.actions')}: ${task.title}`} buttonClassName="ds-button ds-button--text ds-button--icon" label={<LineIcon name="more" size={18} />}>
      {rights.editTasks ? <>
        <button onClick={onEdit} role="menuitem" type="button">{t('learn.task.menuEdit')}</button>
        <button onClick={onDuplicate} role="menuitem" type="button">{t('learn.task.menuDup')}</button>
        {task.status === 'published'
          ? <button onClick={() => onStatus('draft')} role="menuitem" type="button">{t('learn.task.menuDraft')}</button>
          : <button onClick={() => onStatus('published')} role="menuitem" type="button">{t('learn.task.menuPublish')}</button>}
        <button onClick={() => onStatus('archived')} role="menuitem" type="button">{t('learn.task.menuArchive')}</button>
        {onMove ? <button onClick={onMove} role="menuitem" type="button">{t('learn.mat.move')}</button> : null}
      </> : null}
      {rights.deleteTasks ? <button className="ds-menu__danger" onClick={onDelete} role="menuitem" type="button">{t('learn.task.menuDelete')}</button> : null}
    </Menu>
  );
}
