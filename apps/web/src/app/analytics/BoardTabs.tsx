import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { Dashboards } from '../../shared/api/analytics.js';
import { ConfirmDialog } from '../../shared/adminPage.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { NameWindow } from '../../shared/nameWindow.js';
import { activeBoard, addBoard, MAIN_BOARD, removeBoard, replaceBoard } from './boards.js';

type Props = { value: Dashboards; disabled: boolean; onChange: (value: Dashboards, done: 'saved' | 'deleted' | 'switched') => void };

/** The tabs of a person's dashboards with adding, renaming and deleting. */
export function BoardTabs({ value, disabled, onChange }: Props) {
  const { t } = useTranslation();
  const [dialog, setDialog] = useState<'new' | 'rename' | 'delete' | null>(null);
  const current = activeBoard(value);
  const nameOf = (id: string, name: string) => (id === MAIN_BOARD ? name || t('analytics.boards.main') : name);
  const save = (name: string) => {
    if (dialog === 'new') onChange(addBoard(value, `db-${crypto.randomUUID().slice(0, 8)}`, name), 'saved');
    else onChange(replaceBoard(value, { ...current, name }), 'saved');
    setDialog(null);
  };
  return (
    <div className="an-boards">
      {/* One strip as in the reference; the buttons for the layouts stand outside the list of tabs. */}
      <div className="an-tabs2">
        <div aria-label={t('analytics.boards.label')} role="tablist">
          {value.boards.map((board) => (
            <button aria-selected={board.id === current.id} disabled={disabled} key={board.id} onClick={() => onChange({ ...value, activeId: board.id }, 'switched')} role="tab" type="button">{nameOf(board.id, board.name)}</button>
          ))}
        </div>
        <button disabled={disabled || value.boards.length >= 12} onClick={() => setDialog('new')} type="button"><LineIcon name="plus" size={16} />{t('analytics.boards.new')}</button>
        {!disabled && current.id !== MAIN_BOARD && <>
          <button aria-label={t('analytics.boards.rename')} className="an-tabs2__icon" onClick={() => setDialog('rename')} type="button"><LineIcon name="pen" size={16} /></button>
          <button aria-label={t('analytics.boards.delete')} className="an-tabs2__icon is-danger" onClick={() => setDialog('delete')} type="button"><LineIcon name="trash" size={16} /></button>
        </>}
      </div>
      {(dialog === 'new' || dialog === 'rename') && (
        <NameWindow
          initial={dialog === 'rename' ? current.name : ''}
          label={t('analytics.boards.name')}
          maxLength={60}
          onClose={() => setDialog(null)}
          onSave={save}
          placeholder={t('analytics.boards.placeholder')}
          required={t('analytics.boards.nameRequired')}
          saveLabel={dialog === 'new' ? t('analytics.boards.create') : t('analytics.boards.save')}
          title={dialog === 'new' ? t('analytics.boards.new') : t('analytics.boards.renameTitle')}
        />
      )}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('analytics.boards.remove')}
        message={t('analytics.boards.deleteText', { name: current.name })}
        onCancel={() => setDialog(null)}
        onConfirm={() => { onChange(removeBoard(value, current.id), 'deleted'); setDialog(null); }}
        open={dialog === 'delete'}
        title={t('analytics.boards.deleteTitle')}
        variant="danger"
      />
    </div>
  );
}
