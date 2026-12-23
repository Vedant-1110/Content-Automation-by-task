export type StatusTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[var(--qs-surface)] text-[var(--qs-text)] border-[var(--qs-divider)]',
  accent: 'bg-[var(--qs-accent-soft)] text-[var(--qs-text)] border-[var(--qs-divider)]',
  success: 'bg-[var(--qs-success-bg)] text-[var(--qs-success)] border-[var(--qs-divider)]',
  warning: 'bg-[var(--qs-warning-bg)] text-[var(--qs-warning)] border-[var(--qs-divider)]',
  danger: 'bg-[var(--qs-danger-bg)] text-[var(--qs-danger)] border-[var(--qs-divider)]',
};

export function StatusChip({
  label,
  tone = 'neutral',
  className = '',
}: {
  label: string;
  tone?: StatusTone;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[var(--qs-radius-chip)] border-2 px-2 py-0.5 text-xs font-semibold ${TONE_CLASSES[tone]} ${className}`}
    >
      {label}
    </span>
  );
}
