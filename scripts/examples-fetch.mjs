/**
 * Fetches the examples registry the Examples list reads, and writes it into
 * the content tree as `examples/registry.json`, where Nuxt Content finds it.
 *
 * The registry is one JSON document the Druxt examples describe themselves
 * in. examples-source.json names its public address, and EXAMPLES_REGISTRY
 * names another in its place: a mirror's address, or the path of a file for
 * local work.
 *
 * A registry that cannot be fetched, answers anything but 200, is not JSON
 * or has no list of lines stops the build. Written as an empty registry, it
 * would take every example off the site with nothing to say why. A registry
 * whose list of lines is empty is a registry, and is written.
 *
 *   node scripts/examples-fetch.mjs [destination]
 *
 * Without a destination it writes into nuxt/content, which `npm run setup`
 * links. The image build gives it one of its own.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')

/** The file that names the registry's address, beside this script's directory. */
export const PIN = path.join(ROOT, 'examples-source.json')

/** The content tree, and the registry's place in it. */
const CONTENT = 'nuxt/content'
const DOCUMENT = 'examples/registry.json'

/** How long the registry's host has to answer. */
const TIMEOUT_MS = 30000

/**
 * Whether a source is a web address. Anything else is the path of a file.
 *
 * @param {string} source - The source.
 * @returns {boolean} True for an http or https address.
 */
const isAddress = (source) => /^https?:\/\//i.test(source)

/**
 * Where the registry is read from.
 *
 * @param {*} pinned - examples-source.json, as it is read.
 * @param {object} [env] - The environment.
 * @returns {string} EXAMPLES_REGISTRY when it is set, or the pinned address.
 */
export function sourceOf(pinned, env = process.env) {
  const override = String(env.EXAMPLES_REGISTRY ?? '').trim()
  if (override) return override
  const registry = pinned && typeof pinned.registry === 'string' ? pinned.registry.trim() : ''
  if (!registry) {
    throw new Error('examples-source.json names no registry, and EXAMPLES_REGISTRY is not set.')
  }
  return registry
}

/**
 * Where the registry is written.
 *
 * @param {string} [given] - A path to write it at, from the root when it is relative.
 * @param {string} [root] - The repository's root.
 * @returns {string} The path. Without one given, the registry's place in the content tree.
 */
export function destinationOf(given, root = ROOT) {
  if (given) return path.resolve(root, given)
  // The content tree is a link `npm run setup` makes. A directory made here
  // in its place would stop that link from being made.
  if (!fs.existsSync(path.join(root, CONTENT))) {
    throw new Error(`No content tree at ${CONTENT}. Run npm run setup first.`)
  }
  return path.join(root, CONTENT, DOCUMENT)
}

/**
 * Reads the registry's text from its address, or from a file.
 *
 * @param {string} source - A web address, or a path.
 * @param {object} [options] - How to read it.
 * @param {Function} [options.fetch] - The fetch to ask the address with.
 * @param {string} [options.root] - The directory a relative path is from.
 * @returns {Promise<string>} The text.
 */
export async function read(source, { fetch = globalThis.fetch, root = process.cwd() } = {}) {
  if (!isAddress(source)) {
    const file = path.resolve(root, source)
    try {
      return await fs.promises.readFile(file, 'utf8')
    } catch (error) {
      throw new Error(`The examples registry could not be read from ${file}: ${error.message}`)
    }
  }
  let response
  try {
    response = await fetch(source, { redirect: 'follow', signal: AbortSignal.timeout(TIMEOUT_MS) })
  } catch (error) {
    throw new Error(`The examples registry could not be fetched from ${source}: ${error.message}`)
  }
  if (response.status !== 200) {
    throw new Error(`The examples registry at ${source} answered ${response.status}, not 200.`)
  }
  return response.text()
}

/**
 * The registry a text holds.
 *
 * @param {string} text - The text that was read.
 * @param {string} source - Where it was read from, for the error.
 * @returns {object} The registry document.
 */
export function parse(text, source) {
  let document
  try {
    document = JSON.parse(text)
  } catch (error) {
    throw new Error(`The examples registry from ${source} is not JSON: ${error.message}`)
  }
  const isObject = Boolean(document) && typeof document === 'object' && !Array.isArray(document)
  if (!isObject || !Array.isArray(document.lines)) {
    throw new Error(`The examples registry from ${source} has no \`lines\` array.`)
  }
  return document
}

/**
 * Reads the registry, checks it and writes it. Nothing is written, and a
 * registry written earlier is left as it was, unless all of it holds.
 *
 * @param {object} options - What to read and where to write it.
 * @param {string} options.source - A web address, or a path.
 * @param {string} options.destination - The file to write.
 * @param {Function} [options.fetch] - The fetch to ask the address with.
 * @param {string} [options.root] - The directory a relative source is from.
 * @returns {Promise<{ source: string, destination: string, lines: number, examples: number }>}
 *   What was written, and how much it holds.
 */
export async function fetchRegistry({ source, destination, fetch, root }) {
  const document = parse(await read(source, { fetch, root }), source)
  await fs.promises.mkdir(path.dirname(destination), { recursive: true })
  await fs.promises.writeFile(destination, `${JSON.stringify(document, null, 2)}\n`)
  const examples = document.lines.reduce(
    (count, line) => count + (Array.isArray(line?.examples) ? line.examples.length : 0),
    0
  )
  return { source, destination, lines: document.lines.length, examples }
}

/**
 * Runs the fetch from the command line.
 *
 * @param {string[]} [args] - The arguments: an optional destination.
 * @param {object} [env] - The environment.
 * @returns {Promise<void>} Resolves once the registry is written.
 */
export async function main(args = process.argv.slice(2), env = process.env) {
  const pinned = JSON.parse(fs.readFileSync(PIN, 'utf8'))
  const done = await fetchRegistry({
    source: sourceOf(pinned, env),
    destination: destinationOf(args[0]),
  })
  const count = (number, noun) => `${number} ${noun}${number === 1 ? '' : 's'}`
  // A path inside the repository is said from its root, as the scripts beside this one say theirs.
  const within = path.relative(ROOT, done.destination)
  const written = within.startsWith('..') ? done.destination : within
  console.log(
    `The examples registry from ${done.source} is in ${written}: ` +
      `${count(done.lines, 'line')} and ${count(done.examples, 'example')}.`
  )
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().catch((error) => {
    console.error(error.message)
    process.exit(1)
  })
}
