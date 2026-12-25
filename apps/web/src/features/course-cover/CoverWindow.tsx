import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { updateCourse } from '../../shared/api/courses.js';
import { Segmented } from '../../shared/learning.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { CourseCover, CourseCoverPicker } from './CourseCover.js';

type Mode = 'icon' | 'auto';

/** Stage 28.3: «Обложка и иконка» (reference `dlg-cover`): a preview, the choice «Иконка / Авто» and the colour and icon of the course. */
export function CoverWindow({ course, onClose, onSaved }: {
  course: { id: string; title: string; color?: string | null; coverIcon?: string | null };
  onClose: () => void;
  onSaved: () => void;
}) {
  const { t } = useTranslation();
  const [mode, setMode] = useState<Mode>(course.coverIcon ? 'icon' : 'auto');
  const [pick, setPick] = useState<{ color: string | null; coverIcon: string | null }>({ color: course.color ?? null, coverIcon: course.coverIcon ?? null });
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      await updateCourse(course.id, mode === 'auto' ? { color: null, coverIcon: null } : { color: pick.color ?? 'purple', coverIcon: pick.coverIcon ?? 'book' });
      onSaved();
    } catch { setFailed(true); setBusy(false); }
  }

  const shown = mode === 'auto' ? { color: course.color ?? null, coverIcon: null } : pick;
  return (
    <WindowFrame
      footer={<>
        <Button onClick={onClose} type="button" variant="secondary">{t('learn.cancel')}</Button>
        <Button disabled={busy} onClick={() => void save()} type="button">{t('learn.folderSave')}</Button>
      </>}
      onClose={onClose}
      open
      title={t('learn.cover.title')}
      wide
    >
      <div className="lr-covpv"><CourseCover color={shown.color} height={150} icon={shown.coverIcon} large /></div>
      <div style={{ margin: '14px 0' }}>
        <Segmented
          label={t('learn.cover.title')}
          onChange={setMode}
          options={[{ value: 'icon', label: t('learn.cover.icon'), icon: 'star' }, { value: 'auto', label: t('learn.cover.auto'), icon: 'refresh' }]}
          value={mode}
        />
      </div>
      {mode === 'auto'
        ? <p className="lr-msg">{t('learn.cover.autoText')}</p>
        : <CourseCoverPicker color={pick.color} icon={pick.coverIcon} onChange={setPick} />}
      {failed && <p className="lr-msg" role="alert"><LineIcon name="flag" size={16} /> {t('learn.cover.failed')}</p>}
    </WindowFrame>
  );
}
