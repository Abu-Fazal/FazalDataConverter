import { cn } from '@/components/ui/utils.js';

export function Skeleton({ className, ...props }) {
  return (
    <div
      aria-hidden="true"
      className={cn('animate-pulse rounded-lg bg-surface-tertiary', className)}
      {...props}
    />
  );
}