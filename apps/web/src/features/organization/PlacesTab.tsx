import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { updateDepartment } from '../../shared/api/departments.js';
import type { OrgDepartment } from '../../shared/api/organizationWorkspace.js';
import { departmentPath, departmentStats } from './model.js';
import { useOrg } from './orgContext.js';

const ZONES = ['Asia/Almaty', 'Asia/Qyzylorda', 'Asia/Aqtobe', 'Asia/Oral', 'Europe/Moscow'];
const LANGUAGES = [['ru', 'Русский'], ['en', 'English'], ['kk', 'Қазақша'], ['zh', '中文']] as const;

function PlaceRow({ department }: { department: OrgDepartment }) {
  const { t } = useTranslation();
  const { index, act } = useOrg();
  const [address, setAddress] = useState(department.address ?? '');
  const name = departmentPath(index, department.id);
  const save = (change: Parameters<typeof updateDepartment>[1]) => act(() => updateDepartment(department.id, change), t('org.card.saved'));
  const zones = department.timezone && !ZONES.includes(department.timezone) ? [...ZONES, department.timezone] : ZONES;

  return (
    <tr>
      <th scope="row">{name}</th>
      <td>
        <input
          aria-label={t('org.places.addressOf', { name })}
          maxLength={300}
          onBlur={() => { if (address.trim() !== (department.address ?? '')) void save({ address: address.trim() || null }); }}
          onChange={(event) => setAddress(event.target.value)}
          placeholder={t('org.places.addressPlaceholder')}
          value={address}
        />
      </td>
      <td>
        <select aria-label={t('org.places.zoneOf', { name })} onChange={(event) => { void save({ timezone: event.target.value || null }); }} value={department.timezone ?? ''}>
          <option value="">{t('org.places.default')}</option>
          {zones.map((zone) => <option key={zone} value={zone}>{zone}</option>)}
        </select>
      </td>
      <td>
        <select aria-label={t('org.places.languageOf', { name })} onChange={(event) => { void save({ language: event.target.value || null }); }} value={department.language ?? ''}>
          <option value="">{t('org.places.default')}</option>
          {LANGUAGES.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
        </select>
      </td>
      <td>{departmentStats(index, department.id).people}</td>
      <td><Link aria-label={t('org.places.codesOf', { name, count: department.workplaces })} className="ds-button ds-button--secondary ds-button--sm" to="/admin/workplaces">{department.workplaces}</Link></td>
    </tr>
  );
}

/** «Места»: the address, the time zone and the language of every department. */
export function PlacesTab() {
  const { t } = useTranslation();
  const { index } = useOrg();
  return (
    <section className="hd-card">
      <header className="og-head"><div><h2>{t('org.places.title')}</h2><small>{t('org.places.hint')}</small></div></header>
      <div aria-label={t('org.places.title')} className="admin-table-wrap" role="region" tabIndex={0}>
        <table className="rp-table og-places">
          <thead><tr><th scope="col">{t('org.places.department')}</th><th scope="col">{t('org.places.address')}</th><th scope="col">{t('org.places.zone')}</th><th scope="col">{t('org.places.language')}</th><th scope="col">{t('org.places.people')}</th><th scope="col">QR</th></tr></thead>
          <tbody>{index.departments.map((department) => <PlaceRow department={department} key={`${department.id}|${department.address}`} />)}</tbody>
        </table>
      </div>
    </section>
  );
}
