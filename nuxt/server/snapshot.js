/**
 * The last running build's pages, kept where the next build can serve them.
 *
 * Lagoon retires the old frontend as soon as the new one holds the port, and
 * the new one then builds for a minute or more. The page cache lives inside
 * the container and goes with the old pod, so until now every deploy showed
 * the starting page, a 503, for that long.
 *
 * A running build copies its rendered pages here, on a volume that outlives
 * the pod, and the next build serves them while it builds. They are served
 * read-only: the scripts are stripped, because the API they call is not
 * served until the new build is up. Links still work as ordinary page loads,
 * each answered from the snapshot. The stylesheets and the other assets the
 * pages load from `/_nuxt/` are copied with them, since the new build's
 * assets carry other names. The list of docs pages goes too, so `/mcp` and
 * the machine-readable indexes answer throughout.
 *
 * Each copy is written under a temporary name and renamed into place once
 * complete, so a reader never sees half of one.
 */
const fs = require('fs')
const path = require('path')

// A snapshot directory is named for the time it was taken.
const STAMP = /^\d+$/

// Marks a snapshot as complete, and says what it holds.
const READY = 'READY'

// The same file until then.
const WRITING = 'WRITING'

// The docs pages `/mcp` and the indexes are answered from.
const DOCS = 'docs.json'

// Starts the name of a snapshot that is being removed.
const REMOVED = '.removed-'

// How old an unfinished snapshot is before it is taken as abandoned, in milliseconds.
const ABANDONED = 60 * 60 * 1000

// Scripts are what the snapshot leaves out. Structured data stays: it is
// read by search engines, not run.
const SCRIPT = /<script\b(?![^>]*\btype=["']?application\/ld\+json)[^>]*>[\s\S]*?<\/script>/gi
const SCRIPT_LINK = /<link\b[^>]*\bhref=["'][^"']*\.m?js["'][^>]*>/gi

const TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

/**
 * A rendered page with its scripts taken out.
 *
 * @param {string} html - The page as the page cache stored it.
 * @returns {string} The page without scripts or script preloads.
 */
const stripScripts = (html) => html.replace(SCRIPT, '').replace(SCRIPT_LINK, '')

/**
 * Every file under a directory, as paths relative to it.
 *
 * @param {string} dir - The directory.
 * @returns {Promise<string[]>} The relative paths, or none where it is missing.
 */
const walk = async (dir) => {
  const found = []
  const visit = async (rel) => {
    let entries
    try {
      entries = await fs.promises.readdir(path.join(dir, rel), { withFileTypes: true })
    } catch (e) {
      return
    }
    for (const entry of entries) {
      const child = path.join(rel, entry.name)
      if (entry.isDirectory()) await visit(child)
      else if (entry.isFile()) found.push(child)
    }
  }
  await visit('')
  return found
}

/**
 * A path under a root, or null where it would leave it.
 *
 * @param {string} root - The directory.
 * @param {string} rel - The path below it.
 * @returns {string|null} The absolute path.
 */
const inside = (root, rel) => {
  const base = path.resolve(root)
  const file = path.resolve(base, `.${path.sep}${rel}`)
  return file.startsWith(base + path.sep) ? file : null
}

/**
 * The snapshots under a root, newest first.
 *
 * @param {string} root - The snapshot volume.
 * @returns {string[]} The complete snapshots' directory names.
 */
const complete = (root) => {
  let names
  try {
    names = fs.readdirSync(root)
  } catch (e) {
    return []
  }
  return names
    .filter((name) => STAMP.test(name) && fs.existsSync(path.join(root, name, READY)))
    .sort((a, b) => Number(b) - Number(a))
}

/**
 * Take snapshots of a running build.
 *
 * @param {object} options - Options.
 * @param {string} options.root - The volume snapshots are kept on.
 * @param {number} [options.keep] - How many complete snapshots to keep.
 * @param {Function} [options.now] - The clock, for the snapshot's name.
 * @param {Function} [options.log] - Logs a line.
 * @returns {{ publish: Function }} The snapshot writer.
 */
const createSnapshots = ({ root, keep = 2, now = Date.now, log = () => {} }) => {
  /**
   * Copy the page cache and the build's assets into a new snapshot.
   *
   * @param {object} source - What to copy.
   * @param {string} source.pagesDir - The page cache's directory.
   * @param {string} source.clientDir - The build's client assets, served at `/_nuxt/`.
   * @param {object[]} [source.docs] - The docs pages, as `/mcp` reads them.
   * @param {string} [source.revision] - The revision the build is from.
   * @returns {Promise<string|null>} The snapshot's directory, or null when there was nothing to copy.
   */
  const publish = async ({ pagesDir, clientDir, docs = null, revision = null }) => {
    const pages = (await walk(pagesDir)).filter((rel) => path.basename(rel) === 'index.html')
    if (!pages.length) {
      log('snapshot: no rendered pages to keep yet')
      return null
    }
    const stamp = String(now())
    const partial = path.join(root, `.partial-${stamp}-${process.pid}`)
    try {
      // Renamed to READY at the end. A cleanup that removes this copy while it
      // is being written takes the file with it, and the rename then fails.
      await fs.promises.mkdir(partial, { recursive: true })
      await fs.promises.writeFile(
        path.join(partial, WRITING),
        JSON.stringify({ revision, pages: pages.length, at: new Date(Number(stamp)).toISOString() }),
      )
      for (const rel of pages) {
        const html = await fs.promises.readFile(path.join(pagesDir, rel), 'utf8')
        const target = path.join(partial, 'pages', rel)
        await fs.promises.mkdir(path.dirname(target), { recursive: true })
        await fs.promises.writeFile(target, stripScripts(html))
      }
      // The scripts are stripped, so only what a stylesheet or an image
      // needs is kept.
      for (const rel of await walk(clientDir)) {
        if (!TYPES[path.extname(rel).toLowerCase()]) continue
        const target = path.join(partial, '_nuxt', rel)
        await fs.promises.mkdir(path.dirname(target), { recursive: true })
        await fs.promises.copyFile(path.join(clientDir, rel), target)
      }
      if (docs && docs.length) await fs.promises.writeFile(path.join(partial, DOCS), JSON.stringify(docs))
      await fs.promises.rename(path.join(partial, WRITING), path.join(partial, READY))
      const dir = path.join(root, stamp)
      await fs.promises.rename(partial, dir)
      log(`snapshot: kept ${pages.length} pages for the next build to serve`)
      await prune()
      return dir
    } catch (error) {
      log(`snapshot: not kept: ${error.message}`)
      await fs.promises.rm(partial, { recursive: true, force: true }).catch(() => {})
      return null
    }
  }

  // The newest complete snapshots stay. So does an unfinished one until it is
  // an hour old: this pod or another may still be writing it.
  const prune = async () => {
    const kept = new Set(complete(root).slice(0, keep))
    const newest = Math.max(0, ...[...kept].map(Number))
    const names = await fs.promises.readdir(root).catch(() => [])
    for (const name of names) {
      const partial = /^\.partial-(\d+)-/.exec(name)
      const old = STAMP.test(name) ? !kept.has(name) && Number(name) < newest : partial && Number(partial[1]) < now() - ABANDONED
      if (old) await remove(name)
      // Left by a removal that was interrupted.
      else if (name.startsWith(REMOVED)) await discard(name)
    }
  }

  const discard = (name) => fs.promises.rm(path.join(root, name), { recursive: true, force: true }).catch(() => {})

  // Moved aside first, in one step. Files are deleted one at a time, and a
  // writer that carried on meanwhile could keep a copy with pages missing.
  const remove = async (name) => {
    const aside = `${REMOVED}${now()}-${process.pid}-${name}`
    try {
      await fs.promises.rename(path.join(root, name), path.join(root, aside))
    } catch (e) {
      // Finished or removed by another server since the directory was read.
      return
    }
    await discard(aside)
  }

  return { publish }
}

/**
 * Read the newest snapshot, as the starting phase serves it.
 *
 * The snapshot is chosen once, when the reader is made: that is before this
 * build has written any of its own.
 *
 * @param {object} options - Options.
 * @param {string} options.root - The volume snapshots are kept on.
 * @param {string} [options.staticDir] - The site's `static/` files, which
 *   this image holds already: the icons and images a page links to.
 * @returns {{ dir: string, page: Function, asset: Function, docs: Function|null }|null} The reader, or null when there is no snapshot.
 */
const readSnapshot = ({ root, staticDir = null }) => {
  const [newest] = complete(root)
  if (!newest) return null
  const dir = path.join(root, newest)
  const pagesDir = path.join(dir, 'pages')
  const assetsDir = path.join(dir, '_nuxt')

  /**
   * A page from the snapshot.
   *
   * @param {string} pathname - The page path.
   * @returns {Buffer|null} The page, or null when the snapshot has none.
   */
  const page = (pathname) => {
    const file = inside(pagesDir, path.join(pathname, 'index.html'))
    try {
      return file ? fs.readFileSync(file) : null
    } catch (e) {
      return null
    }
  }

  /**
   * An asset: from the snapshot for a path under `/_nuxt/`, and from the
   * site's static files otherwise.
   *
   * @param {string} pathname - The request path.
   * @returns {{ body: Buffer, type: string }|null} The asset, or null.
   */
  const asset = (pathname) => {
    const type = TYPES[path.extname(pathname).toLowerCase()]
    if (!type) return null
    const built = pathname.startsWith('/_nuxt/')
    if (!built && !staticDir) return null
    const file = built ? inside(assetsDir, pathname.slice('/_nuxt/'.length)) : inside(staticDir, pathname)
    try {
      return file ? { body: fs.readFileSync(file), type } : null
    } catch (e) {
      return null
    }
  }

  // The docs pages, read once and on the first request for them. Null for a
  // copy with none, which an earlier release may have left.
  let reading = null
  const docsFile = path.join(dir, DOCS)
  const docs = fs.existsSync(docsFile)
    ? () => {
        reading =
          reading ||
          fs.promises
            .readFile(docsFile, 'utf8')
            .then(JSON.parse)
            .catch((error) => {
              // Read again on the next request.
              reading = null
              throw error
            })
        return reading
      }
    : null

  return { dir, page, asset, docs }
}

module.exports = { createSnapshots, readSnapshot, stripScripts }
