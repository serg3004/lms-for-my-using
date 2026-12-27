import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

type Props = { columns: Array<{ key: string; label: string }>; picked: string[]; onChange: (picked: string[]) => void; onClose: () => void };

/** «Колонки таблицы»: which columns the analysis shows. The name always stays; «Не пройдено» is switched by its number above the table. */
export function ColumnsWindow({ columns, picked, onChange, onClose }: Props) {
  const { t } = useTranslation();
  return (
    <WindowFrame footer={<Button onClick={onClose} type="button">{t('admin.reportsPage.done')}</Button>} onClose={onClose} open title={t('admin.reportsPage.columnsTitle')}>
      <div className="an-cols">
        {columns.filter((column) => column.key !== 'name' && column.key !== 'failed').map((column) => {
          const on = picked.includes(column.key);
          return (
            <button aria-pressed={on} key={column.key} onClick={() => onChange(on ? picked.filter((key) => key !== column.key) : [...picked, column.key])} type="button">
              <LineIcon name={on ? 'check' : 'x'} size={16} /> <span>{column.label}</span>
            </button>
          );
        })}
      </div>
    </WindowFrame>
  );
}
