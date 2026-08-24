import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

// Every MCP tool returns pretty-printed JSON as its text content — simple,
// greppable in a transcript, and parseable if a client wants to. No
// outputSchema on the tools (see docs/MCP.md > Tool results) — descriptions
// document the shape in prose instead.
export function toolResult(data: unknown): CallToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
}
