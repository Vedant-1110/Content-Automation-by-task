export type StatusTone = 'neutral' | 'accent' | 'success' | 'warning' | 'danger';

const TONE_CLASSES: Record<StatusTone, string> = {
  neutral: 'bg-[var(--qs-raised)] text-[var(--qs-text-secondary)] border-[var(--qs-divider)]',
  accent: 'bg-[var(--qs-accent-soft)] text-[var(--qs-accent)] border-[var(--qs-accent)]/20',
  success: 'bg-[var(--qs-success-bg)] text-[var(--qs-success)] border-[var(--qs-success)]/20',
  warning: 'bg-[var(--qs-warning-bg)] text-[var(--qs-warning)] border-[var(--qs-warning)]/20',
  danger: 'bg-[var(--qs-danger-bg)] text-[var(--qs-danger)] border-[var(--qs-danger)]/20',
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
      className={`inline-flex items-center gap-1.5 rounded-[var(--qs-radius-chip)] border px-2.5 py-0.5 text-xs font-medium ${TONE_CLASSES[tone]} ${className}`}
    >
      {label}
    </span>
  );
}
