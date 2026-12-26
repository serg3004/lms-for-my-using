import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';

/** Stage 28.3: the window «Курс пока закрыт» (reference `dlg-prelock`): which courses must be passed first. */
export function CourseLockWindow({ courseTitle, missing }: { courseTitle: string; missing: Array<{ id: string; title: string }> }) {
  const { t } = useTranslation();
  const [closed, setClosed] = useState(false);
  return (
    <WindowFrame
      footer={<Button onClick={() => setClosed(true)} type="button" variant="primary">{t('courseDetail.lockedUnderstood')}</Button>}
      onClose={() => setClosed(true)}
      open={!closed}
      title={t('courseDetail.lockedTitle', 'The course is closed for now')}
    >
      <p className="lr-msg">{t('courseDetail.lockedIntro', { title: courseTitle })}</p>
      <ul className="lr-locks">{missing.map((item) => <li key={item.id}><span aria-hidden="true"><LineIcon name="lock" size={18} /></span><a href={`/learn/courses/${encodeURIComponent(item.id)}`}>{item.title}</a></li>)}</ul>
    </WindowFrame>
  );
}
