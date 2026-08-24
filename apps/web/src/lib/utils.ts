import { type ClassValue, clsx } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

// Guards a row/card's "click opens detail" handler against nested inline
// form controls (selects, date inputs, buttons). Each control also calls
// stopPropagation itself, but that isn't reliable for a <select>'s click —
// opening its native dropdown can complete the click gesture in a way that
// still bubbles to the row, so this target-based check is the backstop.
export function isInteractiveElement(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && !!target.closest('select, input, button, a')
}

export const SHORT_MONTHS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
]

// Parses the YYYY-MM-DD wire format into local date components rather than
// handing the string to `new Date()` — that parses as UTC midnight, which
// can display as the previous day in a negative-UTC-offset timezone.
//
// Formats by hand rather than Intl.DateTimeFormat('en-AU', {month: 'short'})
// — Bun's Linux binary lacks the abbreviated-month pattern in its reduced
// ICU data and falls back to the full month name there.
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  if (!year || !month || !day) return isoDate
  return `${day} ${SHORT_MONTHS[month - 1]} ${year}`
}
