import type { CallToolResult, Tool } from '@modelcontextprotocol/sdk/types.js'
import { z } from 'zod'

// Deliberately NOT McpServer.registerTool().
// Full account: docs/MCP.md > Tool registry.
// registerTool()'s generic inference over a Zod input
// (ZodRawShapeCompat/ShapeOutput, the
// SDK's zod3/zod4 compat layer) crashes TypeScript 6.0.3 with a native
// SIGABRT for any non-empty schema — confirmed down to a single optional
// string field, and unaffected by `as any` casts at the call site or by
// raising the process stack size. This registry drives the MCP `Server`'s
// low-level `tools/list` and `tools/call` handlers directly instead: no SDK
// generic is ever instantiated against one of our schemas. `z.infer<Schema>`
// (ordinary zod inference, already used everywhere else in this codebase) is
// the only type-level work happening here, which is unaffected.
type ToolDef = {
  name: string
  title: string
  description: string
  // Heterogeneous registry storage — each register() call site below is
  // fully typed via its own generic; only the shared array element type is
  // loosened.
  schema: z.ZodTypeAny
  // biome-ignore lint/suspicious/noExplicitAny: see comment above
  handler: (args: any) => Promise<CallToolResult>
}

export class ToolRegistry {
  private readonly tools: ToolDef[] = []

  register<Schema extends z.ZodTypeAny>(
    name: string,
    meta: { title: string; description: string },
    schema: Schema,
    handler: (args: z.infer<Schema>) => Promise<CallToolResult>,
  ): void {
    this.tools.push({ name, title: meta.title, description: meta.description, schema, handler })
  }

  list(): Tool[] {
    return this.tools.map((t) => ({
      name: t.name,
      title: t.title,
      description: t.description,
      inputSchema: z.toJSONSchema(t.schema) as Tool['inputSchema'],
    }))
  }

  async call(name: string, rawArgs: unknown): Promise<CallToolResult> {
    const tool = this.tools.find((t) => t.name === name)
    if (!tool) {
      return { content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true }
    }
    try {
      const args = tool.schema.parse(rawArgs ?? {})
      return await tool.handler(args)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      return { content: [{ type: 'text', text: message }], isError: true }
    }
  }
}
