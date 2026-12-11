/**
 * The Druxt module registry, read for the /modules index and its cards.
 *
 * The registry is the public druxt/modules repository, which compiles every
 * Druxt module (the framework's own packages, druxt-contrib and third-party)
 * into one `modules.json`. The site reads it on the server only, from a CDN
 * with the raw GitHub file behind it, and keeps it in memory. A registry that
 * is down or unreadable leaves an empty list. It never fails the page.
 *
 * Everything here is plain JavaScript with the network injected, so the rules
 * are testable without Vue or a live CDN.
 */

/** The compiled registry, in the order it is tried. */
export const REGISTRY_URLS = [
  'https://cdn.jsdelivr.net/gh/druxt/modules@main/modules.json',
  'https://raw.githubusercontent.com/druxt/modules/main/modules.json',
]

/** The `schemaVersion` values this site knows how to read. */
export const SCHEMA_VERSIONS = [1]

/** How long one URL may take before the next is tried, in milliseconds. */
export const FETCH_TIMEOUT = 2500

/** How long a good read is served before it is refreshed, in milliseconds. */
export const CACHE_TTL = 10 * 60 * 1000

/** How long a failed read is remembered, so an outage is not retried on every page. */
export const FAILURE_TTL = 60 * 1000

/**
 * The groups of the index, in the order they render. `who` says who
 * maintains the group's modules.
 */
export const GROUPS = [
  {
    type: 'official',
    heading: 'Druxt packages',
    who: 'Maintained by the Druxt project.',
  },
  {
    type: 'contrib',
    heading: 'Contributed modules',
    who: 'Maintained by the community in the druxt-contrib organisation on GitHub.',
  },
  {
    type: '3rd-party',
    heading: 'Third-party modules',
    who: 'Maintained by their own authors, outside the Druxt project.',
  },
]

/**
 * Fetches one URL as JSON, giving up after `timeout`.
 *
 * @param {Function} fetchFn - A WHATWG fetch.
 * @param {string} url - The URL.
 * @param {number} timeout - Milliseconds before the request is aborted.
 * @returns {Promise<object>} The parsed body.
 */
const fetchJson = async (fetchFn, url, timeout) => {
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  let timer
  const timedOut = new Promise((resolve, reject) => {
    timer = setTimeout(() => {
      if (controller) controller.abort()
      reject(new Error(`timed out after ${timeout}ms`))
    }, timeout)
  })
  try {
    const request = (async () => {
      const res = await fetchFn(url, controller ? { signal: controller.signal } : {})
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res.json()
    })()
    return await Promise.race([request, timedOut])
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Checks a compiled registry and returns its entries, or why it was refused.
 *
 * @param {*} data - The parsed `modules.json`.
 * @returns {{ modules: object[], error: (string|null) }} The usable entries.
 */
export const readRegistry = (data) => {
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    return { modules: [], error: 'the registry is not an object' }
  }
  if (!SCHEMA_VERSIONS.includes(data.schemaVersion)) {
    return { modules: [], error: `unknown schemaVersion ${JSON.stringify(data.schemaVersion)}` }
  }
  if (!Array.isArray(data.modules)) {
    return { modules: [], error: 'the registry has no modules list' }
  }
  const modules = data.modules.filter(
    (entry) => entry && typeof entry === 'object' && typeof entry.name === 'string' && entry.name,
  )
  return { modules, error: null }
}

/**
 * Reads the registry from the first URL that answers with a file this site
 * knows. Never throws: when every URL fails, the result is an empty list
 * with the reasons.
 *
 * @param {object} options - The read.
 * @param {Function} options.fetch - A WHATWG fetch.
 * @param {string[]} [options.urls] - The URLs to try, in order.
 * @param {number} [options.timeout] - Milliseconds allowed per URL.
 * @returns {Promise<{ modules: object[], source: (string|null), errors: string[] }>} The entries.
 */
export const fetchRegistry = async ({ fetch: fetchFn, urls = REGISTRY_URLS, timeout = FETCH_TIMEOUT }) => {
  const errors = []
  for (const url of urls) {
    try {
      const { modules, error } = readRegistry(await fetchJson(fetchFn, url, timeout))
      if (error) {
        // A refused file is refused at every URL: they serve the same commit.
        errors.push(`${url}: ${error}`)
        return { modules: [], source: null, errors }
      }
      return { modules, source: url, errors }
    } catch (err) {
      errors.push(`${url}: ${err.message}`)
    }
  }
  return { modules: [], source: null, errors }
}

/**
 * A registry read with an in-memory cache. A fresh read is served as it is;
 * a stale one is served at once while it refreshes in the background, so
 * only the first render after a start waits on the network. A failed
 * refresh keeps the last good list.
 *
 * @param {object} options - The cache.
 * @param {Function} options.fetch - A WHATWG fetch.
 * @param {Function} [options.now] - The clock, in milliseconds.
 * @param {Function} [options.log] - Where refusals and failures are reported.
 * @param {string[]} [options.urls] - The URLs to try, in order.
 * @param {number} [options.timeout] - Milliseconds allowed per URL.
 * @param {number} [options.ttl] - How long a good read is fresh.
 * @param {number} [options.failureTtl] - How long a failed read is remembered.
 * @returns {Function} An async function returning the registry's entries.
 */
export const createRegistryReader = ({
  fetch: fetchFn,
  now = Date.now,
  log = () => {},
  urls,
  timeout,
  ttl = CACHE_TTL,
  failureTtl = FAILURE_TTL,
}) => {
  let cached = null
  let expires = 0
  let pending = null

  const refresh = () => {
    if (!pending) {
      pending = fetchRegistry({ fetch: fetchFn, urls, timeout })
        .then(({ modules, source, errors }) => {
          if (errors.length) log(`Module registry: ${errors.join('; ')}`)
          if (source) {
            cached = modules
            expires = now() + ttl
          } else {
            // Keep the last good list through an outage, but do not ask again
            // on every page while it lasts.
            if (!cached) cached = []
            expires = now() + failureTtl
          }
          return cached
        })
        .finally(() => {
          pending = null
        })
    }
    return pending
  }

  return async () => {
    if (cached && now() < expires) return cached
    if (cached) {
      refresh().catch(() => {})
      return cached
    }
    return refresh()
  }
}

/**
 * A module's display title, from its registry key.
 *
 * @param {string} name - The registry key, such as `config-pages`.
 * @returns {string} The title, such as `Config Pages`.
 */
export const titleOf = (name) =>
  name
    .split('-')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ')

/**
 * Whether an entry is the Druxt framework itself, which has no Druxt range of
 * its own to declare.
 *
 * @param {object} entry - A registry entry.
 * @returns {boolean}
 */
export const isFramework = (entry) => entry.framework === true || entry.category === 'core'

/**
 * The supported Druxt range, as a visitor reads it.
 *
 * @param {object} entry - A registry entry.
 * @returns {string} The line for the card.
 */
export const rangeText = (entry) => {
  if (isFramework(entry)) return 'The Druxt framework itself'
  // The registry is written elsewhere, so a range that is not text counts as
  // not declared.
  const declared = (entry.compatibility || {}).druxt
  const range = typeof declared === 'string' ? declared.trim() : ''
  if (!range || range === 'unknown') return 'Supported Druxt versions not declared'
  return `Supports Druxt ${range}`
}

/**
 * The site's own pages for a module, each present only where the generated
 * documentation has the page, so a card never links to a 404.
 *
 * @param {string} name - The registry key, which is the docs directory name.
 * @param {Set<string>} paths - Every content path, such as `/modules/entity/README`.
 * @returns {{ dir: (string|null), api: (string|null), changelog: (string|null) }} The links.
 */
export const docLinks = (name, paths) => {
  const has = (path) => paths.has(path)
  return {
    dir: has(`/modules/${name}/README`) ? `/modules/${name}` : null,
    api: has(`/api/packages/${name}/index`) ? `/api/packages/${name}` : null,
    changelog: has(`/api/packages/${name}/CHANGELOG`) ? `/api/packages/${name}/CHANGELOG` : null,
  }
}

/**
 * One registry entry as a card: only the fields the listing renders, so the
 * state the server hands the browser stays small.
 *
 * @param {object} entry - A registry entry.
 * @param {object} [context] - What the site has for the entry.
 * @param {Set<string>} [context.paths] - Every content path.
 * @param {object} [context.titles] - Titles of the module pages, keyed by registry key.
 * @returns {object} The card.
 */
export const toCard = (entry, { paths = new Set(), titles = {} } = {}) => {
  const links = docLinks(entry.name, paths)
  return {
    name: entry.name,
    type: entry.type || '3rd-party',
    // Only a title of its own: a module named `constructor` must not get
    // the one every object inherits.
    title: (Object.prototype.hasOwnProperty.call(titles, entry.name) && titles[entry.name]) || titleOf(entry.name),
    description: entry.description || '',
    npm: entry.npm || null,
    website: entry.website || (entry.repo ? `https://github.com/${entry.repo}` : null),
    framework: isFramework(entry),
    range: rangeText(entry),
    ...links,
  }
}

/**
 * The index's groups, each with its own heading and only the modules of its
 * type. An archived module is left out, and so is an empty group. A type
 * this site does not know is grouped as third-party: the registry derives
 * every owner outside the project as `3rd-party`.
 *
 * @param {object[]} entries - Registry entries.
 * @param {object} [context] - Passed to toCard.
 * @returns {object[]} `{ type, heading, who, modules }` per group.
 */
export const groupModules = (entries, context) => {
  const known = GROUPS.map((group) => group.type)
  const cards = entries
    .filter((entry) => entry.archived !== true)
    .map((entry) => toCard(entry, context))
    .map((card) => (known.includes(card.type) ? card : { ...card, type: '3rd-party' }))
  // The framework first, then by name.
  const byName = (a, b) => (b.framework - a.framework) || (a.name < b.name ? -1 : 1)
  return GROUPS.map((group) => ({
    ...group,
    modules: cards.filter((card) => card.type === group.type).sort(byName),
  })).filter((group) => group.modules.length)
}

/**
 * A card for a module the site documents, built from its docs alone: the
 * fallback while the registry has nothing to give. It has no range line,
 * because only the registry records one.
 *
 * @param {object} doc - The module's README: `{ title, description, dir }`.
 * @param {Set<string>} paths - Every content path.
 * @returns {object} The card.
 */
export const documentedCard = (doc, paths) => {
  const name = doc.dir.split('/')[2]
  const { api, changelog } = docLinks(name, paths)
  return {
    name,
    type: 'official',
    title: doc.title,
    description: doc.description || '',
    npm: null,
    website: null,
    framework: name === 'druxt',
    range: null,
    dir: doc.dir,
    api,
    changelog,
  }
}

/**
 * The store's module state. `modules`, behind the menu, the breadcrumb and
 * the module switcher, is the site's own documented modules whatever the
 * registry gives, so the navigation never depends on a third party. The
 * groups, behind the cards, come from the registry, or from the documented
 * modules when the registry gives nothing.
 *
 * @param {object} context - What the server read.
 * @param {object[]} context.entries - Registry entries, empty when the read failed.
 * @param {object[]} context.documented - Module READMEs: `{ title, description, dir }`, in menu order.
 * @param {Set<string>} [context.paths] - The API reference's content paths.
 * @param {Function} [context.log] - Told of an error the cards could not be built past.
 * @returns {{ modules: object[], groups: object[] }} The state to commit.
 */
export const buildModuleState = ({ entries, documented, paths = new Set(), log = () => {} }) => {
  // A README with no directory cannot be linked to, so it is no module here.
  const modules = documented.filter((doc) => doc && typeof doc.dir === 'string' && doc.dir.split('/')[2])
  const all = new Set(paths)
  const titles = Object.create(null)
  for (const doc of modules) {
    all.add(`${doc.dir}/README`)
    titles[doc.dir.split('/')[2]] = doc.title
  }
  // The cards never take the navigation with them: an entry they cannot be
  // built from leaves the documented modules as the cards, and a failure
  // there leaves no cards.
  let groups = []
  try {
    groups = groupModules(entries, { paths: all, titles })
  } catch (error) {
    log(error)
  }
  if (!groups.length) {
    try {
      // A module the registry marks archived stays out of the fallback too.
      const archived = new Set(
        (Array.isArray(entries) ? entries : []).filter((entry) => entry && entry.archived === true).map((entry) => entry.name)
      )
      const cards = modules
        .filter((doc) => !archived.has(doc.dir.split('/')[2]))
        .map((doc) => documentedCard(doc, all))
      if (cards.length) groups = [{ ...GROUPS[0], modules: cards }]
    } catch (error) {
      log(error)
    }
  }
  return { modules, groups }
}
