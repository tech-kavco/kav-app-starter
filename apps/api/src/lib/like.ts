// Escapes ILIKE's wildcard characters so a name containing '%' or '_' (rare,
// but not impossible in free-text names) is matched literally rather than as
// a pattern. Used by the MCP name-resolution repo helpers.
export function escapeLikeTerm(term: string): string {
  return term.replace(/[\\%_]/g, (c) => `\\${c}`)
}
