// A small categorical palette for telling projects apart at a glance in
// task lists/boards — distinct from the app's semantic tokens (moss/rust/
// amber mean something specific; these don't, they're just "different").
const PROJECT_PALETTE: ReadonlyArray<{ bg: string; text: string }> = [
  { bg: '#e6edf4', text: '#2b5a88' }, // harbor
  { bg: '#e2eee7', text: '#1f6f52' }, // moss
  { bg: '#f5e9d6', text: '#a8681c' }, // amber
  { bg: '#f4e5e0', text: '#ad4a31' }, // rust
  { bg: '#eae6f4', text: '#5c4a99' }, // violet
  { bg: '#e1eef2', text: '#1f7a8c' }, // teal
  { bg: '#f4e6ef', text: '#9c3f77' }, // plum
  { bg: '#eef1e0', text: '#5a6b1f' }, // olive
]

function hashString(input: string): number {
  let hash = 0
  for (let i = 0; i < input.length; i++) {
    hash = (Math.imul(hash, 31) + input.charCodeAt(i)) | 0
  }
  return Math.abs(hash)
}

export function getProjectColor(projectId: string): { bg: string; text: string } {
  // biome-ignore lint/style/noNonNullAssertion: index is always in range (a modulo of the array's own length)
  return PROJECT_PALETTE[hashString(projectId) % PROJECT_PALETTE.length]!
}
