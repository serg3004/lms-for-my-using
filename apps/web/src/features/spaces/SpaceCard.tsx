import { useTranslation } from 'react-i18next';

import type { Space } from '../../shared/api/accounts.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Avatar, Button } from '../../shared/ui.js';

/** White text on a dark space colour, dark text on a light one, so the head of a card is always readable. */
function inkFor(color: string): '#fff' | '#172033' {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.3 ? '#172033' : '#fff';
}

/** The coloured top of a card: the first letter and whether this space is the open one or archived. */
function CardHead({ space }: { space: Space }) {
  const { t } = useTranslation();
  const ink = inkFor(space.color);
  return (
    <div className={ink === '#fff' ? 'sp-card__head' : 'sp-card__head sp-card__head--light'} style={{ background: space.color, color: ink }}>
      <b aria-hidden="true">{space.name.slice(0, 1).toUpperCase()}</b>
      {space.current ? <span className="sp-card__chip"><LineIcon name="check" size={13} />{t('spaces.here')}</span> : space.archived ? <span className="sp-card__chip">{t('spaces.archived')}</span> : null}
    </div>
  );
}

type Props = {
  space: Space;
  isOwner: boolean;
  /** The space being opened right now: the other «Войти» buttons wait. */
  entering: string | null;
  onEnter: () => void;
  onManage: () => void;
  onRestore: () => void;
  onArchive: () => void;
};

export function SpaceCard({ space, isOwner, entering, onEnter, onManage, onRestore, onArchive }: Props) {
  const { t } = useTranslation();
  return (
    <li className={`sp-card${space.current ? ' sp-card--current' : ''}${space.archived ? ' sp-card--archived' : ''}`}>
      <CardHead space={space} />
      <div className="sp-card__body">
        <h2>{space.name}</h2>
        <dl className="sp-stats">
          <div><dd>{space.users}</dd><dt>{t('spaces.users')}</dt></div>
          <div><dd>{space.courses}</dd><dt>{t('spaces.courses')}</dt></div>
          <div><dd>{space.assignments}</dd><dt>{t('spaces.assignments')}</dt></div>
        </dl>
        <p className="sp-card__label">{t('spaces.admins')}</p>
        {space.admins.length ? space.admins.slice(0, 2).map((admin) => <p className="sp-admin" key={admin.id}><Avatar decorative firstName={admin.name.split(' ')[0] ?? ''} lastName={admin.name.split(' ')[1]} size="sm" />{admin.name}</p>) : <p className="sp-admin">—</p>}
        {space.admins.length > 2 ? <p className="hm-muted">{t('spaces.more', { n: space.admins.length - 2 })}</p> : null}
        <div className="sp-card__actions">
          {space.archived ? (
            isOwner ? <Button onClick={onRestore} type="button" variant="secondary">{t('spaces.restore')}</Button> : null
          ) : (
            <>
              <Button disabled={space.current || entering !== null} onClick={onEnter} type="button" variant="secondary">{entering === space.id ? t('spaces.entering') : space.current ? t('spaces.opened') : t('spaces.enter')}</Button>
              {isOwner ? <Button onClick={onManage} type="button" variant="secondary"><LineIcon name="edit" size={15} /> {t('spaces.manage')}</Button> : null}
            </>
          )}
        </div>
        {isOwner && !space.current && !space.archived ? <button className="sp-card__archive" onClick={onArchive} type="button">{t('spaces.archive')}</button> : null}
      </div>
    </li>
  );
}
