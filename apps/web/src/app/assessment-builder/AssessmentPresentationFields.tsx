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

/** The texts of this tab. */
function useScreenTexts() {
  const { t } = useTranslation();
  return { t, screen: (key: string) => t(`admin.assessmentBuilder.screens.${key}`), label: (key: string) => t(`assessments.presentation.${key}`) };
}

type Change = (value: AssessmentPresentation) => void;

function StartScreenBlock({ value, onChange, material, onMaterialChange }: {
  value: AssessmentPresentation; onChange: Change; material?: string | null; onMaterialChange?: (material: string | null) => void;
}) {
  const { screen, label } = useScreenTexts();
  const startOn = value.titleScreen !== false;
  return (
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
  );
}

function EndScreenBlock({ value, onChange }: { value: AssessmentPresentation; onChange: Change }) {
  const { screen, label } = useScreenTexts();
  return (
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
  );
}

type SaveStatus = 'saving' | 'saved' | 'error' | undefined;
type ParsedTheme = ReturnType<typeof assessmentThemeSchema.safeParse>;

/** An administrator may keep the chosen look for new tests. */
function DefaultTheme({ admin, theme, status, onStatus }: { admin: boolean; theme: ParsedTheme; status: SaveStatus; onStatus: (status: SaveStatus) => void }) {
  const { t, label } = useScreenTexts();
  async function save() {
    if (!theme.success) return;
    onStatus('saving');
    try {
      await apiRequest('/assessments/default-theme', { method: 'PATCH', body: JSON.stringify(theme.data) });
      onStatus('saved');
    } catch {
      onStatus('error');
    }
  }
  return (
    <>
      {admin && <Button type="button" variant="secondary" disabled={!theme.success || status === 'saving'} onClick={save}>{label('setDefault')}</Button>}
      {status === 'saved' && <p role="status">{label('defaultSaved')}</p>}
      {status === 'error' && <p role="alert">{t('admin.assessmentBuilder.saveError')}</p>}
    </>
  );
}

function useIsAdmin() {
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let active = true;
    void getCurrentUser().then((user) => {
      if (active) setAdmin(user.roles.includes('admin'));
    }, () => {});
    return () => { active = false; };
  }, []);
  return admin;
}

function LookBlock({ value, onChange }: { value: AssessmentPresentation; onChange: Change }) {
  const { screen, label } = useScreenTexts();
  const admin = useIsAdmin();
  const [saveStatus, setSaveStatus] = useState<SaveStatus>();
  const theme = value.theme ?? {};
  const parsedTheme = assessmentThemeSchema.safeParse(theme);
  const accent = parsedTheme.data?.accent;

  function changeTheme(update: Partial<typeof theme>) {
    setSaveStatus(undefined);
    onChange({ ...value, theme: { ...theme, ...update } });
  }

  return (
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
      <DefaultTheme admin={admin} theme={parsedTheme} status={saveStatus} onStatus={setSaveStatus} />
    </section>
  );
}

function sampleStyle(theme: NonNullable<AssessmentPresentation['theme']>) {
  const parsed = assessmentThemeSchema.safeParse(theme);
  const accent = parsed.data?.accent;
  return {
    '--assessment-accent': theme.accent ?? '#2563EB',
    '--assessment-on-accent': accent ? assessmentAccentContrast(accent).foreground : '#fff',
    '--assessment-button-radius': assessmentButtonShapes[theme.buttonShape ?? 'rounded'],
    fontFamily: theme.bodyFont ? assessmentFonts[theme.bodyFont] : undefined,
  } as React.CSSProperties;
}

type SampleProps = { value: AssessmentPresentation; title: string; description?: string | null; material?: string | null; headingStyle?: React.CSSProperties };

function StartSample({ title, description, material, headingStyle }: Omit<SampleProps, 'value'>) {
  const { t, screen } = useScreenTexts();
  return <>
    <h4 style={headingStyle}>{title}</h4>
    {description && <RichText value={description} />}
    {material ? <AssessmentMaterial value={material} /> : <p className="assessment-screens__empty">{screen('noPicture')}</p>}
    <span className="assessment-screens__button">{t('assessments.startBtn')}</span>
  </>;
}

function EndSample({ value, headingStyle }: { value: AssessmentPresentation; headingStyle?: React.CSSProperties }) {
  const { screen, label } = useScreenTexts();
  const finalMode = value.finalScreen ?? 'results';
  if (finalMode === 'none') return <p className="assessment-screens__empty">{screen('sampleNoEnd')}</p>;
  return <>
    <h4 style={headingStyle}>{label('completed')}</h4>
    {finalMode === 'message'
      ? (value.completionMessage ? <RichText value={value.completionMessage} /> : <p className="assessment-screens__empty">{screen('noMessage')}</p>)
      : <p>{screen('sampleResult')}</p>}
  </>;
}

/** How the first and the last screen will look. */
function ScreenSample({ value, title, description, material }: Omit<SampleProps, 'headingStyle'>) {
  const { screen } = useScreenTexts();
  const [sampleScreen, setSampleScreen] = useState<'start' | 'end'>('start');
  const theme = value.theme ?? {};
  const headingStyle = theme.headingFont ? { fontFamily: assessmentFonts[theme.headingFont] } : undefined;
  return (
    <aside className="assessment-screens__sample" aria-label={screen('sampleTitle')}>
      <div className="assessment-screens__switch" role="group" aria-label={screen('sampleTitle')}>
        {(['start', 'end'] as const).map((item) => <button key={item} type="button" aria-pressed={sampleScreen === item}
          onClick={() => setSampleScreen(item)}>{screen(item === 'start' ? 'sampleStart' : 'sampleEnd')}</button>)}
      </div>
      <div className="assessment-screens__screen" style={sampleStyle(theme)}>
        {sampleScreen === 'end' ? <EndSample headingStyle={headingStyle} value={value} />
          : value.titleScreen !== false ? <StartSample description={description} headingStyle={headingStyle} material={material} title={title} />
            : <p className="assessment-screens__empty">{screen('sampleNoStart')}</p>}
      </div>
    </aside>
  );
}

export function AssessmentPresentationFields({ value, onChange, title = '', description, material, onMaterialChange }: {
  value: AssessmentPresentation;
  onChange: (value: AssessmentPresentation) => void;
  title?: string;
  description?: string | null;
  material?: string | null;
  onMaterialChange?: (material: string | null) => void;
}) {
  return <div className="assessment-screens">
    <div className="assessment-screens__fields">
      <StartScreenBlock material={material} onChange={onChange} onMaterialChange={onMaterialChange} value={value} />
      <EndScreenBlock onChange={onChange} value={value} />
      <LookBlock onChange={onChange} value={value} />
    </div>
    <ScreenSample description={description} material={material} title={title} value={value} />
  </div>;
}
