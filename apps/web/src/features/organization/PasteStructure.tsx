import { useTranslation } from 'react-i18next';

import { WindowFrame } from '../../shared/windowFrame.js';
import { LinesImportCard } from './LinesImportCard.js';

/** «Вставить списком» from the top of the screen: the list import of «Импорт и синхронизация» in a window. */
export function PasteStructure({ onImported, onClose }: { onImported: () => void; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <WindowFrame onClose={onClose} open title={t('org.paste.title')} wide>
      <LinesImportCard bare onImported={() => { onImported(); onClose(); }} />
    </WindowFrame>
  );
}
