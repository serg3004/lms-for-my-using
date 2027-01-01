import type { TFunction } from 'i18next';

/** The switch of the whole module. It closes the checks for everybody, so only an administrator may change it. */
export function ModuleSwitchField({ checked, disabled, onChange, t }: { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void; t: TFunction }) {
  return (
    <div className="admin-form__field">
      <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44 }}>
        <input checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)} style={{ width: 'auto' }} type="checkbox" />
        {' '}{t('admin.checklists.settings.moduleEnabled', 'Module enabled for this organization')}
      </label>
      <p className="admin-form__hint">{t('admin.checklists.settings.moduleEnabledHint', 'When switched off, new checks cannot be scheduled or conducted. Past results stay.')}</p>
    </div>
  );
}
