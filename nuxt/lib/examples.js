/**
 * The examples list: the Druxt example apps, read from the registry they
 * describe themselves in.
 *
 * Plain JavaScript with no Vue, so the reading, the order and the filters are
 * tested on their own. components/app/examples/List.vue draws what this
 * gives it, and hands the demo of the example a reader runs to the demo
 * panel of lib/try-demo.js.
 *
 * The site keeps no list of examples. The registry is one document, with the
 * examples of each Druxt line, written by the examples themselves, so
 * collect() is the one place that knows its shape, and it trusts none of it:
 * a field that is missing or of the wrong kind is left out, and a document
 * that is not a registry is no examples.
 *
 * An example that is on several lines is listed once, with a row for each,
 * and with one screenshot: the poster of the newest of its lines that has one.
 * A line is a branch of Druxt, such as `1.0.x`. An example written for an
 * older line can run on a newer one through its compatibility layer, on a
 * branch such as `2.0.x-compat`. The registry lists that branch as a line of
 * its own, straight after the line it runs on, and the list draws it as a
 * row under that line. Where a compat example is listed makes no difference:
 * its own `druxt` says what it is.
 */

import { demoFrom, image, keptStartAction } from './try-demo.js'

/** A Druxt line as the registry writes it: `0.x`, `1.0.x`, `2.0.x-compat`. */
const LINE = /^(\d+)(?:\.(\d+))?\.x(-compat)?$/

/** An example's name, which is also its anchor on the page. */
const NAME = /^[a-z][a-z0-9-]*$/

/** The language names are ordered in, so the server and the browser agree. */
const LOCALE = 'en'

/**
 * Whether a value is a plain object, as JSON reads one.
 *
 * @param {*} value - The value.
 * @returns {boolean} True for an object that is not an array.
 */
const isObject = (value) => Boolean(value) && typeof value === 'object' && !Array.isArray(value)

/**
 * A value as a list.
 *
 * @param {*} value - The value.
 * @returns {Array} The list, empty for anything that is not one.
 */
const list = (value) => (Array.isArray(value) ? value : [])

/**
 * A value as text: a string trimmed, a number written out, and anything
 * else as nothing.
 *
 * @param {*} value - The value.
 * @returns {string} The text.
 */
const text = (value) => {
  if (typeof value === 'string') return value.trim()
  return typeof value === 'number' && Number.isFinite(value) ? String(value) : ''
}

/**
 * An object's own property. A registry is written by other people, so a name
 * every object answers to, such as `constructor`, is not read as one of its.
 *
 * @param {*} object - The object.
 * @param {string} key - The property.
 * @returns {*} Its value, or undefined.
 */
const own = (object, key) =>
  isObject(object) && Object.prototype.hasOwnProperty.call(object, key) ? object[key] : undefined

/**
 * Orders two Druxt lines, newest first. A compat branch sorts after the
 * native branch of its line, and a line written some other way sorts last.
 *
 * @param {string} a - A line, such as `1.0.x` or `2.0.x-compat`.
 * @param {string} b - Another.
 * @returns {number} Negative when a comes first.
 */
export const byLine = (a, b) => {
  const parts = (line) => {
    const found = LINE.exec(line)
    if (!found) return [-1, -1, 0]
    return [Number(found[1]), Number(found[2] ?? -1), found[3] ? 0 : 1]
  }
  const [x, y] = [parts(a), parts(b)]
  return y[0] - x[0] || y[1] - x[1] || y[2] - x[2]
}

/**
 * A value as a reader sees it: the name the registry gives it, or the value
 * as it is written. A UI framework or a feature the registry has no name
 * for is still listed.
 *
 * @param {object} labels - The registry's labels, by kind: `ui`, `features`, `renderer`.
 * @param {string} kind - The kind of value.
 * @param {string} value - The value, such as `tailwind`.
 * @returns {string} Such as `Tailwind CSS`.
 */
export const labelOf = (labels, kind, value) => {
  const label = own(own(labels, kind), value)
  return typeof label === 'string' && label.trim() ? label.trim() : String(value)
}

/**
 * What renders a row: its renderer and that renderer's version.
 *
 * @param {{ renderer: string, rendererVersion: string }} row - A row from collect().
 * @param {object} labels - The registry's labels.
 * @returns {string} Such as `Nuxt 4`, or nothing when the registry names neither.
 */
export const rendererOf = ({ renderer, rendererVersion }, labels) =>
  [renderer && labelOf(labels, 'renderer', renderer), rendererVersion].filter(Boolean).join(' ')

/**
 * A row's line as a reader sees it.
 *
 * @param {{ line: string, compat: boolean }} row - A row from collect().
 * @returns {string} Such as `Druxt 2.0.x`, or `Druxt 2.0.x, compatibility layer`.
 */
export const lineOf = ({ line, compat }) => `Druxt ${line}${compat ? ', compatibility layer' : ''}`

/**
 * The registry's labels, with only the kinds that are written as a map.
 *
 * @param {*} labels - The labels as the document has them.
 * @returns {object} The labels by kind.
 */
const labelsOf = (labels) =>
  Object.fromEntries(Object.entries(isObject(labels) ? labels : {}).filter(([, names]) => isObject(names)))

/**
 * An example's features, each with whether it needs a real Drupal. A feature
 * named only among those that need Drupal is still a feature.
 *
 * @param {*} features - What the example shows.
 * @param {*} drupalOnly - Which of those do not work on the mock.
 * @returns {Array<{ name: string, drupalOnly: boolean }>} The features.
 */
const featuresOf = (features, drupalOnly) => {
  const only = new Set(list(drupalOnly).filter((name) => typeof name === 'string' && name))
  const names = new Set([...list(features).filter((name) => typeof name === 'string' && name), ...only])
  return [...names].map((name) => ({ name, drupalOnly: only.has(name) }))
}

/**
 * An example's links, each kept only when it is a web address: a registry's
 * text is not the site's own, and a link is followed.
 *
 * @param {*} links - The links as the example has them.
 * @returns {{ repository?: string, stackblitz?: string, site?: string }} The links.
 */
const linksOf = (links) =>
  Object.fromEntries(
    ['repository', 'stackblitz', 'site']
      .map((kind) => [kind, own(links, kind)])
      .filter(([, address]) => typeof address === 'string' && /^https?:\/\//.test(address))
  )

/**
 * One example on one line, as the list draws it.
 *
 * @param {*} example - The example as a line of the registry has it.
 * @param {*} listed - The line it is listed under.
 * @returns {object|null} The row, or null for an entry that is not an example.
 */
const rowOf = (example, listed) => {
  if (!isObject(example) || typeof example.name !== 'string' || !NAME.test(example.name)) return null
  // The example's own line says when it is a compat branch. Without one, it
  // is on the line it is listed under.
  const druxt = typeof example.druxt === 'string' && LINE.test(example.druxt) ? example.druxt : text(listed)
  if (!druxt) return null
  const { name } = example
  const stackblitz = isObject(example.stackblitz) ? example.stackblitz : null
  return {
    key: `${name}@${druxt}`,
    name,
    title: text(example.title) || name,
    description: text(example.description),
    druxt,
    line: druxt.replace(/-compat$/, ''),
    compat: /-compat$/.test(druxt),
    renderer: text(example.renderer),
    rendererVersion: text(example.rendererVersion),
    ui: text(example.ui),
    // An SPDX expression, shown as it is written.
    license: typeof example.license === 'string' ? example.license.trim() : '',
    features: featuresOf(example.features, example.drupalOnly),
    links: linksOf(example.links),
    // Absent, the example cannot run in a browser tab.
    stackblitz: stackblitz && {
      repo: stackblitz.repo,
      branch: stackblitz.branch,
      file: stackblitz.file,
      view: stackblitz.view,
    },
    poster: typeof example.poster === 'string' ? example.poster : '',
    posterWide: typeof example.posterWide === 'string' ? example.posterWide : '',
  }
}

/**
 * Reads the registry into what the list draws: each example once, with a
 * row for every line it is on, and the filter options the rows put to use.
 *
 * The document is `{ labels, lines: [{ druxt, examples: [...] }] }`, as
 * Nuxt Content reads it from `content/examples/registry.json`, with Nuxt
 * Content's own fields beside those. This is the one function that reads
 * that shape.
 *
 * @param {*} document - The registry document, or nothing when there is none.
 * @returns {{ labels: object, lines: string[], uis: string[], examples: Array<{ name: string, title: string, description: string, poster: string, rows: object[] }> }}
 *   The labels by kind, the lines newest first, the UI frameworks in use by
 *   name, and the examples in the registry's order, each with its
 *   screenshot and its rows newest first.
 */
export const collect = (document) => {
  const labels = labelsOf(own(document, 'labels'))
  const byName = new Map()
  const seen = new Set()
  // The registry decides the order of the examples, and so which one leads.
  // Its lines are read newest first, wherever the document has them, and
  // each as it lists its examples. An example has the place it first has.
  const newestFirst = [...list(own(document, 'lines'))].sort((a, b) =>
    byLine(text(own(a, 'druxt')), text(own(b, 'druxt')))
  )
  for (const line of newestFirst) {
    for (const example of list(own(line, 'examples'))) {
      const row = rowOf(example, own(line, 'druxt'))
      // Listed twice on one line, an example is drawn as it was first listed.
      if (!row || seen.has(row.key)) continue
      seen.add(row.key)
      byName.set(row.name, [...(byName.get(row.name) || []), row])
    }
  }
  const examples = [...byName.entries()].map(([name, rows]) => {
    rows.sort((a, b) => byLine(a.druxt, b.druxt))
    // The newest line describes the example as it is now.
    const [{ title, description }] = rows
    // Its screenshot is the example's own, and not a row's, so a filter
    // that hides the line it was taken on leaves the card its picture. An
    // address the page may not draw is no screenshot.
    const poster = rows.map((row) => image(row.poster)).find(Boolean) || ''
    return { name, title, description, poster, rows }
  })
  const all = examples.flatMap(({ rows }) => rows)
  const lines = [...new Set(all.map(({ line }) => line))].sort(byLine)
  const uis = [...new Set(all.map(({ ui }) => ui).filter(Boolean))].sort((a, b) =>
    labelOf(labels, 'ui', a).localeCompare(labelOf(labels, 'ui', b), LOCALE)
  )
  return { labels, lines, uis, examples }
}

/** What Nuxt Content says of a path it holds no document at. */
const NOT_FOUND = /^\/\S* not found$/

/**
 * Whether an error from Nuxt Content says the registry is not there, which
 * is a build without one and reads as no examples. Anything else is a
 * registry that could not be read, and is not to be shown as an empty one.
 *
 * On the server Nuxt Content throws `<path> not found`. In the browser it
 * asks its API, which answers 404 for any query that failed and sends the
 * server's message with it, so the message is read there too.
 *
 * @param {*} error - What reading the registry threw.
 * @returns {Promise<boolean>} True when the document is missing.
 */
export const notThere = async (error) => {
  if (!error || typeof error !== 'object') return false
  let { message } = error
  if (error.response) {
    if (error.response.status !== 404) return false
    try {
      message = (await error.response.json())?.message
    } catch (e) {
      return false
    }
  }
  return typeof message === 'string' && NOT_FOUND.test(message)
}

/**
 * Whether a row is among what a reader asked to see.
 *
 * @param {{ line: string, ui: string }} row - A row from collect().
 * @param {{ line?: string, ui?: string }} [wanted] - The line and the UI
 *   framework asked for. Either left out means any.
 * @returns {boolean} True when the row is on that line and uses that UI.
 */
export const matches = (row, wanted = {}) =>
  (!wanted.line || row.line === wanted.line) && (!wanted.ui || row.ui === wanted.ui)

/**
 * The examples a reader asked to see, each with only the rows that match.
 * An example with no such row is left out.
 *
 * @param {Array<{ rows: object[] }>} examples - The examples from collect().
 * @param {{ line?: string, ui?: string }} [wanted] - The line and the UI framework asked for.
 * @returns {Array<object>} The examples to draw.
 */
export const shown = (examples, wanted = {}) =>
  examples
    .map((example) => ({ ...example, rows: example.rows.filter((row) => matches(row, wanted)) }))
    .filter(({ rows }) => rows.length)

/**
 * The demo the panel runs for a row, or none for an example that cannot run
 * in a browser tab. The panel's title names the example and its line. Its
 * headline begins with the description and goes on ", running in this tab",
 * so that is the example's title and line, and not the registry's own
 * description, which is a sentence.
 *
 * @param {object} row - A row from collect().
 * @returns {object|null} The demo, shaped as lib/try-demo.js's DEMO, or null.
 */
export const demoOf = (row) => {
  if (!row || !row.stackblitz) return null
  return demoFrom({
    ...row.stackblitz,
    poster: row.poster,
    posterWide: row.posterWide,
    title: `${row.title} · ${lineOf(row)}`,
    description: `${row.title} on Druxt ${row.line}${row.compat ? ', through the compatibility layer' : ''}`,
  })
}

/**
 * The row whose Run was kept across the reload that isolates the page. A
 * Run on a page that is not isolated reloads it, and the panel keeps the
 * demo it was for. The reloaded page draws no panel until a row is picked,
 * so the list finds the row the kept Start names and picks it again.
 *
 * @param {*} kept - The value the panel kept in session storage.
 * @param {Array<object>} rows - The rows of the list.
 * @param {number} now - The time, in milliseconds.
 * @param {number} place - The panel's place among the page's demo panels, from 0.
 * @param {string} path - The page's path.
 * @returns {object|undefined} The row, or undefined when the kept Start is none of theirs.
 */
export const keptRow = (kept, rows, now, place, path) =>
  rows.find((row) => {
    const demo = demoOf(row)
    return Boolean(demo) && keptStartAction(kept, demo, now, place, path) === 'take'
  })
