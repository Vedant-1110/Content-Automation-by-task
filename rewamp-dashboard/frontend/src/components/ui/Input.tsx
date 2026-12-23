import { useId, type InputHTMLAttributes } from 'react';

export interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  hint?: string;
}

export function Input({ label, error, hint, id, className = '', ...props }: InputProps) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const errorId = `${inputId}-error`;

  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={inputId} className="text-[13px] font-medium text-[var(--qs-text)]">
        {label}
      </label>
      <input
        id={inputId}
        aria-invalid={Boolean(error)}
        aria-describedby={error ? errorId : undefined}
        className={`h-10 w-full rounded-[var(--qs-radius-control)] border-2 bg-[var(--qs-surface)] px-3 text-sm text-[var(--qs-text)] placeholder:text-[var(--qs-text-secondary)] focus:outline-none focus:ring-2 focus:ring-[var(--qs-accent)] ${
          error ? 'border-[var(--qs-danger)]' : 'border-[var(--qs-input-border)]'
        } ${className}`}
        {...props}
      />
      {error ? (
        <p id={errorId} className="text-xs text-[var(--qs-danger)]">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-[var(--qs-text-secondary)]">{hint}</p>
      ) : null}
    </div>
  );
}
