import { trace } from '@opentelemetry/api'
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http'
import { resourceFromAttributes } from '@opentelemetry/resources'
import { BatchSpanProcessor, NodeTracerProvider } from '@opentelemetry/sdk-trace-node'
import { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } from '@opentelemetry/semantic-conventions'

const serviceName = process.env.SERVICE_NAME ?? 'app-api'

// Parse OTEL_EXPORTER_OTLP_HEADERS="key1=value1,key2=value2" (standard OTel env var)
function parseOtlpHeaders(raw: string): Record<string, string> {
  const headers: Record<string, string> = {}
  for (const pair of raw.split(',')) {
    const idx = pair.indexOf('=')
    if (idx > 0) {
      headers[pair.slice(0, idx).trim()] = pair.slice(idx + 1).trim()
    }
  }
  return headers
}

// Tracing is opt-in (OTEL_ENABLED=true) — registering a real provider assumes
// an OTLP collector is running to receive spans. With no provider registered,
// @opentelemetry/api's trace.getTracer() already returns a no-op tracer, so
// callers of `tracer` below never need to branch on whether tracing is on.
if (process.env.OTEL_ENABLED === 'true') {
  const otlpEndpoint = process.env.OTEL_EXPORTER_OTLP_ENDPOINT ?? 'http://localhost:4318'
  const otlpHeaders = process.env.OTEL_EXPORTER_OTLP_HEADERS
    ? parseOtlpHeaders(process.env.OTEL_EXPORTER_OTLP_HEADERS)
    : {}

  const provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: serviceName,
      [ATTR_SERVICE_VERSION]: process.env.npm_package_version ?? '0.0.0',
    }),
    spanProcessors: [
      new BatchSpanProcessor(
        new OTLPTraceExporter({ url: `${otlpEndpoint}/v1/traces`, headers: otlpHeaders }),
      ),
    ],
  })

  provider.register()
}

export const tracer = trace.getTracer(serviceName)
