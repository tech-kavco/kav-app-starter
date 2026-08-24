#!/usr/bin/env bun
/**
 * Run this repo's own invariant rules (.semgrep.yml) locally.
 *
 *   bun run rules            # check
 *   bun run rules --json     # machine-readable, for tooling
 *
 * Why this exists: the rules in .semgrep.yml encode the conventions in
 * AGENTS.md that a type system can't express — the PII repo-layer boundary,
 * where recordAudit() may be called, no db access from MCP tools. CI enforces
 * them, but a coding agent (or a person) writing a service function needs the
 * answer *now*, not after a push. Their `message:` fields are written to say
 * what to do instead, so a violation is self-correcting when you can see it.
 *
 * Semgrep is a Python tool with no usable npm distribution (the `semgrep`
 * package on npm is an unrelated 0.0.1 placeholder), so there is nothing to
 * add to package.json. This resolves it at runtime instead, in order of how
 * likely it is to already be on a given machine, and SKIPS rather than fails
 * when none is available: an unavailable optional linter must not block
 * `bun run check` for someone who has no Python and no Docker. CI installs
 * Semgrep properly, so the rules are still enforced before merge either way.
 */
import { $ } from 'bun'

const ROOT = new URL('..', import.meta.url).pathname
const CONFIG = `${ROOT}.semgrep.yml`

const passthrough = process.argv.slice(2)

type Runner = { name: string; probe: () => Promise<boolean>; argv: (args: string[]) => string[] }

const RUNNERS: Runner[] = [
  {
    name: 'semgrep (on PATH)',
    probe: async () => (await $`command -v semgrep`.nothrow().quiet()).exitCode === 0,
    argv: (args) => ['semgrep', ...args],
  },
  {
    name: 'uvx semgrep',
    probe: async () => (await $`command -v uvx`.nothrow().quiet()).exitCode === 0,
    argv: (args) => ['uvx', '--from', 'semgrep', 'semgrep', ...args],
  },
  {
    name: 'docker',
    probe: async () => (await $`docker info`.nothrow().quiet()).exitCode === 0,
    // The image runs as a non-root user against /src; mounting the repo
    // read-only is enough — Semgrep only reads.
    argv: (args) => [
      'docker',
      'run',
      '--rm',
      '-v',
      `${ROOT}:/src:ro`,
      '-w',
      '/src',
      'semgrep/semgrep',
      'semgrep',
      ...args.map((a) => (a === CONFIG ? '/src/.semgrep.yml' : a)),
    ],
  },
]

async function pickRunner(): Promise<Runner | null> {
  for (const runner of RUNNERS) {
    if (await runner.probe()) return runner
  }
  return null
}

const runner = await pickRunner()

if (!runner) {
  console.log(
    [
      'Skipping repo invariant rules — Semgrep is not available locally.',
      '',
      'These rules still run in CI, so nothing merges without them. To check',
      'before pushing, install any one of:',
      '',
      '  uv       https://docs.astral.sh/uv/     then: bun run rules',
      '  pipx     pipx install semgrep',
      '  Docker   (the image is pulled on first run)',
      '',
      'See docs/Harness.md > Static analysis.',
    ].join('\n'),
  )
  process.exit(0)
}

const args = ['--config', CONFIG, '--error', '--quiet', ...passthrough]
// --error makes a finding exit non-zero (Semgrep's default is 0 even when it
// finds something), which is what makes this usable as a gate.

console.log(`Checking repo invariant rules via ${runner.name}…`)
const [cmd, ...rest] = runner.argv(args)
if (!cmd) throw new Error('runner produced an empty command')

const proc = Bun.spawn([cmd, ...rest], {
  cwd: ROOT,
  stdout: 'inherit',
  stderr: 'inherit',
})
const exitCode = await proc.exited

if (exitCode === 0) {
  console.log('No invariant violations.')
} else {
  console.error(
    '\nOne or more repo invariants were violated. Each message above says what' +
      '\nto do instead — see AGENTS.md and docs/Harness.md > Static analysis.',
  )
}
process.exit(exitCode)
