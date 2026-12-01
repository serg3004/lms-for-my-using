import type { CSSProperties, ReactNode } from 'react';
import { longreadBlockSettingsSchema } from '@lms/shared/longread-theme';

const spacing = { small: 8, medium: 16, large: 24 };
const widths = { narrow: 'min(32rem, 80%)', normal: 'min(42rem, 90%)', full: 'none' };
const palette = {
  surface: 'var(--color-surface)',
  muted: 'var(--color-surface-secondary)',
  accent: 'color-mix(in srgb,var(--color-primary) 9%,var(--color-surface))',
};

export function BlockAppearance({ settings, children }: { settings?: unknown; children: ReactNode }) {
  if (!settings) return children;
  const parsed = longreadBlockSettingsSchema.safeParse(settings);
  if (!parsed.success) return children;
  const { background, backgroundOpacity = 100, paddingTop, paddingBottom, border, rounded, shadow, align, width } = parsed.data;
  if (!background && !paddingTop && !paddingBottom && !border && !rounded && !shadow && !align && !width) return children;
  return <div className="lr-block-appearance" data-background={background} data-width={width}
    style={{
      display: 'flow-root',
      minInlineSize: 0,
      marginInline: 'auto',
      maxInlineSize: width && widths[width],
      ...(background && {
        background: `var(--lr-block-contrast, color-mix(in srgb, ${palette[background]} ${backgroundOpacity}%, transparent))`,
        '--color-text-muted': 'var(--color-text)',
        '--color-text-subtle': 'var(--color-text)',
      }),
      paddingInline: background || border ? 12 : undefined,
      paddingBlockStart: paddingTop && spacing[paddingTop],
      paddingBlockEnd: paddingBottom && spacing[paddingBottom],
      border: border ? '1px solid var(--color-border)' : undefined,
      borderRadius: rounded ? 12 : undefined,
      boxShadow: shadow ? 'var(--shadow-card)' : undefined,
      textAlign: align,
    } as CSSProperties}>{children}</div>;
}
