const radius = 44;
const circumference = 2 * Math.PI * radius;

/** The progress ring of the portal (home and course page). */
export function PortalRing({ value }: { value: number }) {
  return (
    <div style={{ position: 'relative', width: 104, height: 104, margin: '0 auto' }}>
      <svg aria-hidden="true" height="104" viewBox="0 0 104 104" width="104">
        <circle cx="52" cy="52" fill="none" r={radius} stroke="var(--color-surface-muted)" strokeWidth="9" />
        <circle cx="52" cy="52" fill="none" r={radius} stroke="var(--color-primary)" strokeDasharray={`${(value / 100) * circumference} ${circumference}`} strokeLinecap="round" strokeWidth="9" transform="rotate(-90 52 52)" />
      </svg>
      <strong style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', fontSize: 18 }}>{value}%</strong>
    </div>
  );
}
