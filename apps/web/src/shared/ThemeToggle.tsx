import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { THEME_MODES, getStoredThemeMode, resolveTheme, setThemeMode, type ThemeMode } from './themeMode.js';
import { Menu } from './ui.js';

const icons: Record<ThemeMode, ReactNode> = {
  light: <path d="M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42" />,
  dark: <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z" />,
  contrast: <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z" />,
  system: <path d="M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20zM12 2v20" />,
};

function Icon({ mode }: { mode: ThemeMode }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {icons[mode]}
    </svg>
  );
}

/**
 * PR 577: the theme menu of the header. The button shows the icon of the current choice; the menu lists every
 * theme by name with a check on the chosen one, and "same as device" says which theme the device gives now.
 */
export function ThemeToggle() {
  const { t, i18n } = useTranslation();
  const [mode, setMode] = useState<ThemeMode>(getStoredThemeMode);
  const [, refreshDevice] = useState(0);

  useEffect(() => {
    const sync = () => setMode(getStoredThemeMode());
    window.addEventListener('lms-theme-mode', sync);
    const media = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    const device = () => refreshDevice((value) => value + 1);
    media?.addEventListener('change', device);

    return () => {
      window.removeEventListener('lms-theme-mode', sync);
      media?.removeEventListener('change', device);
    };
  }, []);

  const label = t('theme.switchLabel', { mode: t(`theme.${mode}`) });
  const applied = t('theme.appliedNow', { theme: t(`theme.${resolveTheme('system')}`).toLocaleLowerCase(i18n.language) });

  return (
    <Menu
      align="end"
      ariaLabel={label}
      buttonClassName="lang-switcher__btn theme-toggle"
      className="theme-menu"
      label={<Icon mode={mode === 'system' ? resolveTheme('system') : mode} />}
    >
      <p className="ds-menu__hint theme-menu__title">{t('theme.menuLabel')}</p>
      {THEME_MODES.map((value) => (
        <button
          aria-checked={mode === value}
          className={`theme-menu__item${mode === value ? ' theme-menu__item--active' : ''}`}
          key={value}
          onClick={() => setThemeMode(value)}
          role="menuitemradio"
          type="button"
        >
          <Icon mode={value} />
          <span className="theme-menu__text">
            {t(`theme.${value}`)}
            {value === 'system' && <small>{applied}</small>}
          </span>
          <span aria-hidden="true" className="theme-menu__check">{mode === value ? '✓' : ''}</span>
        </button>
      ))}
    </Menu>
  );
}
