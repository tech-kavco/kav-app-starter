/// <reference types="vite/client" />

// Declare every VITE_* var the app reads, so a typo is a type error rather
// than a silent `undefined` at runtime. Both are optional: each read site
// supplies a fallback (see lib/app-config.ts, lib/api-base.ts).
interface ImportMetaEnv {
  readonly VITE_APP_NAME?: string
  readonly VITE_API_URL?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
