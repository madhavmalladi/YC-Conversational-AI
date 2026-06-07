export function Logo({ size = 30 }: { size?: number }) {
  // A neutral arbiter's mark: a balanced table — two parties, one seam.
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" aria-hidden>
      <rect x="1" y="1" width="38" height="38" rx="9" stroke="var(--brass)" strokeWidth="1.5" />
      <line x1="20" y1="7" x2="20" y2="33" stroke="var(--line)" strokeWidth="1.5" />
      <circle cx="12.5" cy="20" r="3.4" stroke="var(--ivory)" strokeWidth="1.6" />
      <circle cx="27.5" cy="20" r="3.4" stroke="var(--ivory)" strokeWidth="1.6" />
      <line x1="15.9" y1="20" x2="24.1" y2="20" stroke="var(--brass)" strokeWidth="1.6" />
    </svg>
  );
}
