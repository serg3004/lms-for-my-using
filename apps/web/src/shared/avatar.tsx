/** The round mark of a person: the initials on a colour, their own chosen one or one picked by the name. */

type AvatarSize = 'sm' | 'md' | 'lg';

type AvatarProps = {
  firstName: string;
  lastName?: string;
  size?: AvatarSize;
};

const AVATAR_PALETTE = ['#2563eb', '#047857', '#7c3aed', '#c2410c', '#be185d'];

function avatarColor(name: string): string {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (name.charCodeAt(i) + ((h << 5) - h)) | 0;
  return AVATAR_PALETTE[Math.abs(h) % AVATAR_PALETTE.length];
}

/** Stage 28.10: the eight gradients of the reference, chosen by the person in the profile. */
export const AVATAR_GRADIENTS = ['#4f46e5,#7c3aed', '#0369a1,#06b6d4', '#067647,#34d399', '#d97706,#f59e0b', '#be185d,#f472b6', '#6d28d9,#a78bfa', '#0f766e,#2dd4bf', '#b91c1c,#fb7185'].map((pair) => `linear-gradient(135deg,${pair})`);

export function Avatar({ firstName, lastName, size = 'md', decorative = false, tone }: AvatarProps & { decorative?: boolean; tone?: number | null }) {
  const background = AVATAR_GRADIENTS[tone ?? -1] ?? avatarColor(`${firstName}${lastName ?? ''}`);
  const initials = `${firstName[0] ?? ''}${lastName?.[0] ?? ''}`.toUpperCase();
  if (decorative) {
    // The initials are drawn by CSS, so they are not part of the visible text of a button that holds the avatar.
    return <span aria-hidden="true" className={`ds-avatar ds-avatar--${size} ds-avatar--drawn`} data-initials={initials} style={{ background }} />;
  }
  return (
    <span
      aria-label={[firstName, lastName].filter(Boolean).join(' ')}
      className={`ds-avatar ds-avatar--${size}`}
      style={{ background }}
    >
      {initials}
    </span>
  );
}
