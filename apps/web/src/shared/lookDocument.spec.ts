// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';

import { exportLook, parseLook } from './lookDocument.js';
import { applyThemeSettings, contrastRatio, darken, defaultThemeSettings, isHexColor, pickLook, sidebarColors } from './theme.js';

afterEach(() => { applyThemeSettings(defaultThemeSettings); });

describe('look document (stage 27.20)', () => {
  it('exports without the logo and reads the same look back', () => {
    const look = { ...defaultThemeSettings, platformName: 'Школа', colorPrimary: '#0f766e', density: 'loose' as const, logoUrl: 'https://x/logo.png', logoObjectKey: 'k' };
    const text = exportLook(look);
    expect(text).not.toContain('logo');
    const back = parseLook(text, defaultThemeSettings)!;
    expect(back).toMatchObject({ platformName: 'Школа', colorPrimary: '#0f766e', density: 'loose' });
  });

  it('drops unknown keys and wrong values and refuses text that is not a look', () => {
    expect(parseLook('not json', defaultThemeSettings)).toBeNull();
    expect(parseLook('[1,2]', defaultThemeSettings)).toBeNull();
    expect(parseLook('{"hello":1}', defaultThemeSettings)).toBeNull();
    const next = parseLook('{"density":"huge","fontSize":"large","colorPrimary":"#be185d","evil":"x"}', defaultThemeSettings)!;
    expect(next.density).toBeUndefined();
    expect(next.fontSize).toBe('large');
    expect(next.colorPrimary).toBe('#be185d');
    expect(next).not.toHaveProperty('evil');
  });

  it('keeps only known look values', () => {
    expect(pickLook({ icon: 'bot', colorMode: 'neon', sidebarStyle: 'brand' })).toEqual({ icon: 'bot', sidebarStyle: 'brand' });
  });
});

describe('colour helpers (stage 27.20)', () => {
  it('measures contrast and darkens a colour', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
    expect(darken('#ffffff', 0.5)).toBe('#808080');
    expect(isHexColor('#12abEF')).toBe(true);
    expect(isHexColor('#12')).toBe(false);
  });

  it('computes the three sidebar colours of each sidebar style', () => {
    expect(sidebarColors('light', '#4f46e5').adminSidebarBackground).toBe('#ffffff');
    expect(sidebarColors('brand', '#0f766e').adminSidebarBackground).toContain('#0f766e');
    expect(sidebarColors('dark', '#0f766e').adminSidebarBackground).toBe(defaultThemeSettings.adminSidebarBackground);
  });

  it('puts density and font size on the page and takes them off again', () => {
    applyThemeSettings({ ...defaultThemeSettings, density: 'compact', fontSize: 'large' });
    expect(document.documentElement.dataset['density']).toBe('compact');
    expect(document.documentElement.dataset['fs']).toBe('large');
    applyThemeSettings({ ...defaultThemeSettings, density: 'normal', fontSize: 'normal' });
    expect(document.documentElement.dataset['density']).toBeUndefined();
    expect(document.documentElement.dataset['fs']).toBeUndefined();
  });
});
