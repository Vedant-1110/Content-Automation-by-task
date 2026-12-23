import type { ReactNode } from 'react';

export function EmptyState({
  message,
  action,
}: {
  message: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-[var(--qs-radius-panel)] border-2 border-[var(--qs-divider)] bg-[var(--qs-surface)] px-6 py-10 text-center">
      <p className="max-w-md text-sm text-[var(--qs-text-secondary)]">{message}</p>
      {action}
    </div>
  );
}
