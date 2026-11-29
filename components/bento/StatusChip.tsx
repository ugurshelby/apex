import { useTranslations } from 'next-intl';

type Status = 'done' | 'next' | 'upcoming';
type StatusChipVariant = 'default' | 'glass';

function statusToneClass(status: Status, variant: StatusChipVariant): string {
  if (variant === 'glass') {
    switch (status) {
      case 'done':
        return 'apex-glass-pill text-white/88';
      case 'next':
        return 'apex-glass-pill border-accent/50 bg-[color-mix(in_oklab,#0b0d12_64%,var(--accent)_36%)] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.2),0_4px_16px_rgba(255,24,1,0.22)]';
      case 'upcoming':
        return 'apex-glass-pill text-white/92';
    }
  }

  switch (status) {
    case 'done':
      return 'border-white/10 bg-white/[0.06] text-text-mid';
    case 'next':
      return 'border-accent/50 bg-accent/10 text-accent';
    case 'upcoming':
      return 'border-zinc-500/30 bg-zinc-500/10 text-text-mid';
  }
}

/**
 * Status chip (design.md §6) — icon + text, never color alone. NEXT carries the
 * single accent cue; DONE/UPCOMING stay neutral. Inline SVG icons (no emoji).
 */
export function StatusChip({
  status,
  variant = 'default',
}: {
  status: Status;
  variant?: StatusChipVariant;
}) {
  const t = useTranslations('ui.status');
  const shell =
    variant === 'glass'
      ? 'inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 font-mono text-[10.5px] font-medium uppercase leading-none tracking-[0.11em] tabular-nums'
      : 'data-tabular inline-flex shrink-0 items-center gap-1.5 rounded-[var(--radius-chip)] border px-2.5 py-1 text-xs font-medium tracking-wide uppercase';

  return (
    <span className={[shell, statusToneClass(status, variant)].join(' ')}>
      <StatusIcon status={status} variant={variant} />
      <span>{t(status)}</span>
    </span>
  );
}

function StatusIcon({
  status,
  variant,
}: {
  status: Status;
  variant: StatusChipVariant;
}) {
  const iconTone = variant === 'glass' ? 'text-white/75' : '';
  if (status === 'done') {
    return (
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        className={iconTone}
        aria-hidden
      >
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }
  if (status === 'next') {
    return (
      <span
        aria-hidden
        className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent motion-reduce:animate-none"
      />
    );
  }
  return (
    <svg
      width="11"
      height="11"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      className={iconTone}
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}
