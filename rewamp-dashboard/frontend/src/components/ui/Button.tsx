import type { ButtonHTMLAttributes, ReactNode } from 'react';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'destructive';

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  loading?: boolean;
  icon?: ReactNode;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-[var(--qs-primary-fill)] text-[var(--qs-primary-fg)] hover:bg-[var(--qs-accent-hover)] border border-transparent shadow-xs font-medium',
  secondary:
    'bg-[var(--qs-surface)] text-[var(--qs-text)] border border-[var(--qs-divider)] hover:bg-[var(--qs-raised)] shadow-2xs font-medium',
  ghost:
    'bg-transparent text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)] hover:bg-[var(--qs-raised)] border border-transparent font-medium',
  destructive:
    'bg-[var(--qs-danger-bg)] text-[var(--qs-danger)] hover:opacity-90 border border-[var(--qs-danger)]/20 font-medium',
};

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  children,
  className = '',
  disabled,
  type = 'button',
  ...props
}: ButtonProps) {
  const sizeClass = size === 'sm' ? 'h-8 px-3 text-xs' : 'h-9 min-h-[36px] px-4 text-sm';
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`inline-flex items-center justify-center gap-2 rounded-[var(--qs-radius-control)] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--qs-accent)] disabled:opacity-50 disabled:cursor-not-allowed ${sizeClass} ${VARIANT_CLASSES[variant]} ${className}`}
      {...props}
    >
      {loading ? (
        <span
          className="h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent"
          aria-hidden="true"
        />
      ) : (
        icon
      )}
      {children}
    </button>
  );
}
