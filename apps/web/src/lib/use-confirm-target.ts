import { useState } from 'react'

// Small state primitive for "confirm before destructive action" flows: holds
// the record pending confirmation (or null when no dialog is open) so a page
// doesn't need to hand-roll open/target state for every Archive/Delete button.
export function useConfirmTarget<T>() {
  const [target, setTarget] = useState<T | null>(null)
  return {
    target,
    open: target !== null,
    request: (value: T) => setTarget(value),
    cancel: () => setTarget(null),
  }
}
