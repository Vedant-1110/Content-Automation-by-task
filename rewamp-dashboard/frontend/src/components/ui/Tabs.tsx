import type { ReactNode } from 'react';

export interface TabItem {
  id: string;
  label: string;
  count?: number;
  icon?: ReactNode;
}

export interface TabsProps {
  items: TabItem[];
  activeId: string;
  onChange: (id: string) => void;
  ariaLabel?: string;
}

export function Tabs({ items, activeId, onChange, ariaLabel = 'Sections' }: TabsProps) {
  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-1 border-b-2 border-[var(--qs-divider)] overflow-x-auto"
    >
      {items.map((item) => {
        const active = item.id === activeId;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={`inline-flex items-center gap-2 whitespace-nowrap px-3 py-2.5 text-sm font-medium border-b-2 transition-colors min-h-[44px] ${
              active
                ? 'border-[var(--qs-accent)] text-[var(--qs-accent)] font-semibold'
                : 'border-transparent text-[var(--qs-text-secondary)] hover:text-[var(--qs-text)]'
            }`}
          >
            {item.icon}
            <span>{item.label}</span>
            {typeof item.count === 'number' && (
              <span className="rounded-[var(--qs-radius-chip)] bg-[var(--qs-raised)] px-1.5 py-0.5 text-xs text-[var(--qs-text-secondary)]">
                {item.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
