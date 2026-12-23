import { Button } from './Button';

export function ErrorState({
  title = 'Something went wrong',
  message,
  onRetry,
  retryLabel = 'Try again',
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-[var(--qs-radius-panel)] border border-[var(--qs-danger)]/30 bg-[var(--qs-danger-bg)] px-4 py-3 text-sm text-[var(--qs-danger)] sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-xs opacity-90">{message}</p>
      </div>
      {onRetry && (
        <Button variant="secondary" size="sm" onClick={onRetry}>
          {retryLabel}
        </Button>
      )}
    </div>
  );
}
