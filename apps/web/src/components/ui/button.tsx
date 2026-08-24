import type { ButtonHTMLAttributes } from 'react'
import { cn } from '@/lib/utils'

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger'

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    'bg-moss-ink text-white hover:bg-moss-ink/90 disabled:opacity-50 disabled:hover:bg-moss-ink',
  secondary:
    'border border-sand bg-surface text-ink-soft hover:bg-surface-2 disabled:opacity-50 disabled:hover:bg-surface',
  ghost: 'text-ink-soft hover:bg-surface-2 disabled:opacity-50 disabled:hover:bg-transparent',
  danger: 'bg-rust text-white hover:bg-rust/90 disabled:opacity-50 disabled:hover:bg-rust',
}

const BASE_CLASSES =
  'inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-harbor focus-visible:ring-offset-1'

// Shared with any non-<button> element that needs to look like one (e.g. a
// <Link> acting as a nav action) — see app-shell.tsx.
export function buttonVariants(variant: ButtonVariant = 'secondary', className?: string) {
  return cn(BASE_CLASSES, VARIANT_CLASSES[variant], className)
}

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant
}

export function Button({
  variant = 'secondary',
  className,
  type = 'button',
  ...props
}: ButtonProps) {
  return <button type={type} className={buttonVariants(variant, className)} {...props} />
}
