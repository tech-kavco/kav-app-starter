import type { HTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export type BadgeTone = 'neutral' | 'moss' | 'rust' | 'harbor'

const TONE_CLASSES: Record<BadgeTone, string> = {
  neutral: 'bg-surface-2 text-ink-soft',
  moss: 'bg-moss-soft text-moss-ink',
  rust: 'bg-rust-soft text-rust',
  harbor: 'bg-harbor-soft text-harbor',
}

type BadgeProps = HTMLAttributes<HTMLSpanElement> & {
  tone?: BadgeTone
}

// A dot + label, not color-only — status must stay legible without color
// (see the UI/UX assessment's accessibility findings).
export function Badge({ tone = 'neutral', className, children, ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-semibold',
        TONE_CLASSES[tone],
        className,
      )}
      {...props}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  )
}
