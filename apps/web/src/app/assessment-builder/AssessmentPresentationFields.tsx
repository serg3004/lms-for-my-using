import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { assessmentAccentContrast, assessmentButtonShapes, assessmentFonts, assessmentThemeSchema, type AssessmentPresentation } from '@lms/shared/assessment-presentation';
import { apiRequest } from '../../shared/apiClient.js';
import { getCurrentUser } from '../../shared/api/auth.js';
import { ColorField } from '../../shared/ColorField.js';
import { Button } from '../../shared/ui.js';
import { FormField } from '../../shared/adminPage.js';
import { RichTextField } from '../../shared/RichTextField.js';
import { RichText } from '../../shared/RichText.js';
import { AssessmentMaterial, AssessmentMaterialField } from '../../features/assessment-materials/AssessmentMaterial.js';

export function AssessmentPresentationFields({ value, onChange, title = '', description, material, onMaterialChange }: {
  value: AssessmentPresentation;
  onChange: (value: AssessmentPresentation) => void;
  title?: string;
  description?: string | null;
  material?: string | null;
  onMaterialChange?: (material: string | null) => void;
}) {
  const { t } = useTranslation();
  const [sampleScreen, setSampleScreen] = useState<'start' | 'end'>('start');
  const screen = (key: string) => t(`admin.assessmentBuilder.screens.${key}`);
  const label = (key: string) => t(`assessments.presentation.${key}`);
  const [admin, setAdmin] = useState(false);
  const [saveStatus, setSaveStatus] = useState<'saving' | 'saved' | 'error'>();
  const theme = value.theme ?? {};
  const parsedTheme = assessmentThemeSchema.safeParse(theme);
  const accent = parsedTheme.data?.accent;
  useEffect(() => {
    let active = true;
    void getCurrentUser().then((user) => {
      if (active) setAdmin(user.roles.includes('admin'));
    }, () => {});
    return () => { active = false; };
  }, []);

  function changeTheme(update: Partial<typeof theme>) {
    setSaveStatus(undefined);
    onChange({ ...value, theme: { ...theme, ...update } });
  }

  const startOn = value.titleScreen !== false;
  const finalMode = value.finalScreen ?? 'results';
  const sampleStyle = {
    '--assessment-accent': theme.accent ?? '#2563EB',
    '--assessment-on-accent': accent ? assessmentAccentContrast(accent).foreground : '#fff',
    '--assessment-button-radius': assessmentButtonShapes[theme.buttonShape ?? 'rounded'],
    fontFamily: theme.bodyFont ? assessmentFonts[theme.bodyFont] : undefined,
  } as React.CSSProperties;
  const headingStyle = theme.headingFont ? { fontFamily: assessmentFonts[theme.headingFont] } : undefined;
  return <div className="assessment-screens">
    <div className="assessment-screens__fields">
      <section className="assessment-screens__block">
        <h3>{screen('startTitle')}</h3>
        <label className="admin-checkbox-field">
          <input type="checkbox" checked={startOn}
            onChange={(event) => onChange({ ...value, titleScreen: event.target.checked })} />
          {label('titleScreen')}
        </label>
        {value.titleScreen === false && <p>{label('noTimer')}</p>}
        <p className="assessment-editor-help">{screen('startHint')}</p>
        {onMaterialChange && <AssessmentMaterialField value={material} onChange={onMaterialChange} label={screen('picture')} open disabled={!startOn} />}
        {!startOn && <p className="assessment-editor-help">{screen('pictureOff')}</p>}
      </section>
      <section className="assessment-screens__block">
        <h3>{screen('endTitle')}</h3>
        <FormField id="assessment-final-screen" label={label('finalScreen')}>
          <select id="assessment-final-screen" value={value.finalScreen ?? 'results'}
            onChange={(event) => onChange({ ...value, finalScreen: event.target.value as AssessmentPresentation['finalScreen'] })}>
            {(['results', 'message', 'none'] as const).map((mode) => <option key={mode} value={mode}>{label(mode)}</option>)}
          </select>
        </FormField>
        {value.finalScreen === 'message' && <RichTextField id="assessment-completion-message" label={label('completionMessage')}
          value={value.completionMessage ?? ''} maxLength={2000}
          onChange={(completionMessage) => onChange({ ...value, completionMessage })} />}
      </section>
      <section className="assessment-screens__block">
        <h3>{screen('lookTitle')}</h3>
        <FormField id="assessment-accent" label={label('accent')} error={parsedTheme.success ? undefined : label('invalidAccent')}>
          <ColorField fallback="#2563EB" label={label('accent')} onChange={(color) => changeTheme({ accent: color })} onUnset={() => changeTheme({ accent: undefined })} value={theme.accent} />
        </FormField>
        {accent && assessmentAccentContrast(accent).white < 4.5 && <p role="status">{label('contrast')}</p>}
        {(['headingFont', 'bodyFont'] as const).map((field) => <FormField key={field} id={field} label={label(field)}>
          <select id={field} value={theme[field] ?? ''} onChange={(event) =>
            changeTheme({ [field]: event.target.value || undefined })}>
            <option value="">{label('defaultFont')}</option>
            {Object.keys(assessmentFonts).map((font) => <option key={font} value={font}>{label(font)}</option>)}
          </select>
        </FormField>)}
        <FormField id="buttonShape" label={label('buttonShape')}>
          <select id="buttonShape" value={theme.buttonShape ?? 'rounded'} onChange={(event) =>
            changeTheme({ buttonShape: event.target.value as keyof typeof assessmentButtonShapes })}>
            {(Object.keys(assessmentButtonShapes) as Array<keyof typeof assessmentButtonShapes>).map((shape) => <option key={shape} value={shape}>{label(`shape_${shape}`)}</option>)}
          </select>
        </FormField>
        {admin && <Button type="button" variant="secondary" disabled={!parsedTheme.success || saveStatus === 'saving'}
          onClick={async () => {
            if (!parsedTheme.success) return;
            setSaveStatus('saving');
            try {
              await apiRequest('/assessments/default-theme', { method: 'PATCH', body: JSON.stringify(parsedTheme.data) });
              setSaveStatus('saved');
            } catch {
              setSaveStatus('error');
            }
          }}>{label('setDefault')}</Button>}
        {saveStatus === 'saved' && <p role="status">{label('defaultSaved')}</p>}
        {saveStatus === 'error' && <p role="alert">{t('admin.assessmentBuilder.saveError')}</p>}
      </section>
    </div>
    <aside className="assessment-screens__sample" aria-label={screen('sampleTitle')}>
      <div className="assessment-screens__switch" role="group" aria-label={screen('sampleTitle')}>
        {(['start', 'end'] as const).map((item) => <button key={item} type="button" aria-pressed={sampleScreen === item}
          onClick={() => setSampleScreen(item)}>{screen(item === 'start' ? 'sampleStart' : 'sampleEnd')}</button>)}
      </div>
      <div className="assessment-screens__screen" style={sampleStyle}>
        {sampleScreen === 'start' ? (startOn ? <>
          <h4 style={headingStyle}>{title}</h4>
          {description && <RichText value={description} />}
          {material ? <AssessmentMaterial value={material} /> : <p className="assessment-screens__empty">{screen('noPicture')}</p>}
          <span className="assessment-screens__button">{t('assessments.startBtn')}</span>
        </> : <p className="assessment-screens__empty">{screen('sampleNoStart')}</p>)
          : finalMode === 'none' ? <p className="assessment-screens__empty">{screen('sampleNoEnd')}</p>
          : <>
            <h4 style={headingStyle}>{label('completed')}</h4>
            {finalMode === 'message'
              ? (value.completionMessage ? <RichText value={value.completionMessage} /> : <p className="assessment-screens__empty">{screen('noMessage')}</p>)
              : <p>{screen('sampleResult')}</p>}
          </>}
      </div>
    </aside>
  </div>;
}
