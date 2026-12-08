// Runs the Model Context Protocol conformance suite against the docs MCP
// server, over real HTTP and a two-page corpus. The suite is the protocol
// maintainers' own, so it reads the server by the specification and not by
// what this repository's tests expect of it.
//
//   node scripts/mcp-conformance.mjs
//   node scripts/mcp-conformance.mjs --suite all
//
// Arguments replace the default, the requirements of the newest revision the
// server answers. The suite needs Node 20 or later.
import http from 'node:http'
import { spawn } from 'node:child_process'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createRequire } from 'node:module'

// Pinned, so a scenario the suite gains later fails a pull request that
// raises this and not one that touched something else. A pre-release, as
// the first to know the 2026-07-28 revision's requirements.
const SUITE = '@modelcontextprotocol/conformance@0.2.0-alpha.12'
const REVISION = '2026-07-28'
// The checks this server cannot pass, and why.
const BASELINE = fileURLToPath(new URL('../tests/mcp-conformance-baseline.yml', import.meta.url))

const require = createRequire(import.meta.url)
const { createDocsMcp } = require('../nuxt/server/docs-mcp.js')

const corpus = async () => [
  {
    route: '/how-to/proxy',
    title: 'Proxy the backend',
    description: 'Through Nuxt.',
    section: 'how-to',
    content: 'See [CORS](/how-to/configure-cors).',
  },
  {
    route: '/how-to/configure-cors',
    title: 'Configure CORS',
    description: 'In Drupal.',
    section: 'how-to',
    content: 'A proxy avoids this.',
  },
]

// The server is told its origin, which is not known until it listens.
let handle
const server = http.createServer((req, res) => handle(req, res))
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
const origin = `http://127.0.0.1:${server.address().port}`
handle = createDocsMcp({ corpus, origin })

// The suite's summary names the scenarios that failed and not the checks.
// It is told to save each scenario's checks, which are read back and printed:
// a failure with a cross, and a warning, which fails the run as well, with
// an exclamation mark.
const work = mkdtempSync(join(tmpdir(), 'mcp-conformance-'))
// The suite leaves a scenario out of its verdict when the revision does not
// score it yet, the header validation among them, so a failure there would
// pass. Every saved check is held to the baseline here as well.
const excused = new Set(
  readFileSync(BASELINE, 'utf8')
    .split('\n')
    .map((line) => (line.match(/^\s*-\s+(\S+:\S+)\s*$/) || [])[1])
    .filter(Boolean)
)
const failures = () => {
  const files = []
  const walk = (dir) => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.isDirectory()) walk(join(dir, entry.name))
      else if (entry.name === 'checks.json') files.push(join(dir, entry.name))
    }
  }
  walk(work)
  if (!files.length) console.log(`\nNo checks were written under ${work}.`)
  const unexcused = []
  for (const file of files.sort()) {
    let checks = []
    try {
      checks = JSON.parse(readFileSync(file, 'utf8'))
    } catch (error) {
      unexcused.push(`${file.slice(work.length + 1)} could not be read`)
      continue
    }
    const failed = checks.filter((check) => /fail|error|warn/i.test(String(check.status)))
    if (!failed.length) continue
    const directory = file.slice(work.length + 1)
    // server-<scenario>-<timestamp>/checks.json
    const scenario = directory
      .replace(/^server-/, '')
      .replace(/-\d{4}-\d{2}-\d{2}T[^/]*\/checks\.json$/, '')
    console.log(`\n${directory}`)
    for (const check of failed) {
      const mark = /warn/i.test(String(check.status)) ? '!' : '✗'
      console.log(`  ${mark} ${check.id} (${check.name}): ${check.description || ''}`)
      if (check.errorMessage) console.log(`      ${check.errorMessage}`)
      if (!excused.has(`${scenario}:${check.id}`)) unexcused.push(`${scenario}:${check.id}`)
    }
  }
  if (unexcused.length) {
    console.log('\nNot in the baseline:')
    for (const entry of [...new Set(unexcused)]) console.log(`  ✗ ${entry}`)
  }
  return files.length > 0 && unexcused.length === 0
}

const args = process.argv.slice(2)
// Run through `npx -p node@22`, as on a machine whose Node is older, this
// process inherits that call's package option, and the suite's own npx
// would read it and take the suite's name for a command.
const env = { ...process.env }
for (const key of Object.keys(env)) {
  if (/^npm_config_(package|call)$/i.test(key)) delete env[key]
}
const suite = spawn(
  'npx',
  [
    '--yes',
    '--package',
    SUITE,
    'conformance',
    'server',
    '--url',
    `${origin}/mcp`,
    '--output-dir',
    work,
    '--expected-failures',
    BASELINE,
    ...(args.length ? args : ['--requirements', REVISION]),
  ],
  { stdio: 'inherit', cwd: work, env }
)
suite.on('error', (error) => {
  console.error(error.message)
  server.close()
  process.exitCode = 1
})
suite.on('exit', (code, signal) => {
  const held = failures()
  server.close()
  // A suite a signal stopped has no exit code, and the checks it saved before
  // then say nothing about the ones it never ran.
  if (code === null) {
    console.error(`The suite was stopped by ${signal}.`)
    process.exitCode = 1
    return
  }
  process.exitCode = code || (held ? 0 : 1)
})
