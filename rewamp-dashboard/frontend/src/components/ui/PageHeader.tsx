import type { ReactNode } from 'react';

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: string;
  action?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-4 border-b border-[var(--qs-divider)]">
      <div className="min-w-0">
        <h1 className="text-2xl sm:text-[28px] leading-tight font-semibold tracking-tight text-[var(--qs-text)] break-words">{title}</h1>
        {subtitle && (
          <p className="mt-1 text-sm text-[var(--qs-text-secondary)]">{subtitle}</p>
        )}
      </div>
      {action && <div className="flex flex-wrap items-center gap-2 shrink-0 max-w-full">{action}</div>}
    </header>
  );
}
