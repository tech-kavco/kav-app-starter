import { app } from './app'

// Railway (and most PaaS) inject PORT and route traffic to it; API_PORT
// remains the local-dev override (see .env.example).
const port = Number(process.env.PORT ?? process.env.API_PORT ?? 3000)

export default {
  port,
  fetch: app.fetch,
}
