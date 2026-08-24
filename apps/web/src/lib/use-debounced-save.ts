import { useEffect, useRef } from 'react'

// Fires `save(value)` a moment after the user stops typing, instead of on
// every keystroke — used for free-text fields (title/description/…) that
// auto-save like select-based properties but shouldn't fire a request per
// character.
export function useDebouncedSave(save: (value: string) => void, delayMs = 600) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current)
    },
    [],
  )
  return (value: string) => {
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => save(value), delayMs)
  }
}
