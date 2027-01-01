import type { CSSProperties } from 'react';
import { assessmentAccentContrast, assessmentButtonShapes, assessmentFonts } from '@lms/shared/assessment-presentation';
import type { AssessmentSummary } from '../../shared/apiClient.js';

/** The colours, buttons and fonts chosen for this test. */
export function takingTheme(presentation: AssessmentSummary['presentation']): CSSProperties | undefined {
  const theme = presentation?.theme;
  if (!theme) return undefined;
  return {
    '--assessment-accent': theme.accent,
    '--assessment-on-accent': theme.accent ? assessmentAccentContrast(theme.accent).foreground : undefined,
    '--assessment-button-radius': theme.buttonShape ? assessmentButtonShapes[theme.buttonShape] : undefined,
    '--assessment-heading-font': theme.headingFont ? assessmentFonts[theme.headingFont] : undefined,
    fontFamily: theme.bodyFont ? assessmentFonts[theme.bodyFont] : undefined,
  } as CSSProperties;
}
