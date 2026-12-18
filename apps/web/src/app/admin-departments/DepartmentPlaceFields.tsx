import { useTranslation } from 'react-i18next';

import { FormField } from '../../shared/adminPage.js';

type PlaceForm = { address: string; timezone: string; language: string };

const LANGUAGES: Array<{ code: string; name: string }> = [
  { code: 'ru', name: 'Русский' },
  { code: 'en', name: 'English' },
  { code: 'kk', name: 'Қазақша' },
  { code: 'zh', name: '中文' },
];

function timeZones(): string[] {
  const read = (Intl as unknown as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf;
  try {
    return read ? read('timeZone') : ['Asia/Almaty', 'Europe/Moscow', 'UTC'];
  } catch {
    return ['Asia/Almaty', 'Europe/Moscow', 'UTC'];
  }
}

/** Stage 27.8: where a department sits: address, time zone and the language of its people. */
export function DepartmentPlaceFields({ idPrefix, value, onChange }: { idPrefix: string; value: PlaceForm; onChange: (next: PlaceForm) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <FormField id={`${idPrefix}-address`} label={t('admin.departments.fieldAddress', 'Address')}>
        <input id={`${idPrefix}-address`} value={value.address} maxLength={300} onChange={(e) => onChange({ ...value, address: e.target.value })} />
      </FormField>
      <FormField id={`${idPrefix}-timezone`} label={t('admin.departments.fieldTimezone', 'Time zone')}>
        <input id={`${idPrefix}-timezone`} list={`${idPrefix}-timezones`} value={value.timezone} maxLength={64} placeholder="Asia/Almaty" onChange={(e) => onChange({ ...value, timezone: e.target.value })} />
        <datalist id={`${idPrefix}-timezones`}>{timeZones().map((zone) => <option key={zone} value={zone} />)}</datalist>
      </FormField>
      <FormField id={`${idPrefix}-language`} label={t('admin.departments.fieldLanguage', 'Language')}>
        <select id={`${idPrefix}-language`} value={value.language} onChange={(e) => onChange({ ...value, language: e.target.value })}>
          <option value="">{t('admin.departments.languageDefault', 'Same as the organisation')}</option>
          {LANGUAGES.map((language) => <option key={language.code} value={language.code}>{language.name}</option>)}
        </select>
      </FormField>
    </>
  );
}
