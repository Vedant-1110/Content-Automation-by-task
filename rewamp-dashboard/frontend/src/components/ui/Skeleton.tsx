export function Skeleton({ className = 'h-4 w-full' }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`animate-pulse rounded-[var(--qs-radius-control)] bg-[var(--qs-raised)] ${className}`}
    />
  );
}
