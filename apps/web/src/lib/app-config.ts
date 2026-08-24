// Single source of truth for the app's user-facing identity. `bun run setup`
// rewrites the fallback below; VITE_APP_NAME overrides it per-environment
// (useful for labelling a staging deploy without a rebuild of the constant).
//
// Nothing else in apps/web should hard-code the product name — import from
// here so a rebrand is one edit.
export const APP_NAME = import.meta.env.VITE_APP_NAME || 'App Starter'
