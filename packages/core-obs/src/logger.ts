type Fields = Record<string, unknown>

const LEVELS = { debug: 0, info: 1, warn: 2, error: 3 } as const
type Level = keyof typeof LEVELS

function parseLevel(raw: string | undefined): number {
  return LEVELS[(raw?.toLowerCase() as Level) ?? 'info'] ?? LEVELS.info
}

const activeLevel = parseLevel(process.env.LOG_LEVEL)

function serializeError(err: unknown): Fields {
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack }
  }
  return { raw: String(err) }
}

function write(level: Level, msg: string, fields?: Fields): void {
  if (LEVELS[level] < activeLevel) return
  const entry: Record<string, unknown> = {
    ...fields,
    level,
    time: new Date().toISOString(),
    msg,
  }
  const out = level === 'error' ? process.stderr : process.stdout
  out.write(`${JSON.stringify(entry)}\n`)
}

export const logger = {
  debug(msg: string, fields?: Fields): void {
    write('debug', msg, fields)
  },
  info(msg: string, fields?: Fields): void {
    write('info', msg, fields)
  },
  warn(msg: string, fields?: Fields): void {
    write('warn', msg, fields)
  },
  error(msg: string, err?: unknown, fields?: Fields): void {
    const errFields = err !== undefined ? { err: serializeError(err) } : undefined
    write('error', msg, { ...errFields, ...fields })
  },
}
