export function personName(user: { firstName: string; lastName: string; email: string } | undefined): string {
  if (!user) return '—';
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}
