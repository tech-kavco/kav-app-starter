import { Counter, collectDefaultMetrics, Histogram, Registry } from 'prom-client'

const prefix = process.env.METRICS_PREFIX ?? 'app'

export const registry = new Registry()

collectDefaultMetrics({ register: registry, prefix: `${prefix}_` })

export const httpRequestsTotal = new Counter({
  name: `${prefix}_http_requests_total`,
  help: 'Total number of HTTP requests',
  labelNames: ['method', 'route', 'status'],
  registers: [registry],
})

export const httpRequestDuration = new Histogram({
  name: `${prefix}_http_request_duration_seconds`,
  help: 'HTTP request duration in seconds',
  labelNames: ['method', 'route', 'status'],
  // Tail extends to 60s deliberately. prom-client's default buckets stop at 5,
  // and histogram_quantile() returns the highest finite bucket bound when the
  // quantile lands in +Inf — so with the default buckets every request
  // slower than 5s reports as exactly 5s, flattening p95/p99 panels and
  // hiding real latency. Adjust to match your slowest expected request path.
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10, 30, 60],
  registers: [registry],
})
