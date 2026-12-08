/** A readable label from a route segment: dashes as spaces, a capital first letter. */
const prettify = (segment) => {
  const words = String(segment || '').replace(/[-_]+/g, ' ').trim()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

const toOf = (item) => ((item || {}).props || {}).to || ''

/**
 * The breadcrumb of a generated page: a module's README, an API reference
 * page or a component's. Drupal holds no route for these, so DruxtBreadcrumb
 * is handed this trail as its value where it would otherwise ask Drupal.
 *
 * @param {object} context - What the trail is built from.
 * @param {string} context.path - The route's path.
 * @param {object[]} context.menu - The site menu, with the generated sections' children.
 * @param {object[]} context.modules - The Druxt modules, `{ title, dir }` each.
 * @param {string[]} context.packages - The packages that are Druxt modules, by unprefixed name.
 * @param {string} context.title - The page's title, when it is known.
 * @returns {object[]} The crumbs: `{ key, text, to?, items? }`, the page's own last.
 */
export const generatedCrumbs = ({ path, menu = [], modules = [], packages = [], title = '' }) => {
  const parts = path.split('/').filter(Boolean)
  if (!parts.length) return []

  const leaf = title || prettify(parts[parts.length - 1])
  const trail = [{ key: 'home', text: 'Home', to: '/' }]

  // Component reference pages belong to the Components section, as in the sidebar.
  const isComponentRef = parts[0] === 'api' && parts[1] === 'packages' && parts[3] === 'components'
  const section = isComponentRef
    ? menu.find((item) => toOf(item) === '/components')
    : menu.find((item) => {
        const to = toOf(item).replace(/\/$/, '')
        return to && to !== '/' && path.startsWith(to)
      })
  if (!section) return trail.concat([{ key: 'page', text: leaf }])

  const atSectionRoot = parts.length === 1
  trail.push({ key: 'section', text: section.text, to: atSectionRoot ? undefined : toOf(section) })
  if (atSectionRoot) return trail

  if (parts[0] === 'modules') {
    const items = modules.map((m) => ({ text: m.title, to: m.dir }))
    const module = items.find((m) => m.to.split('/')[2] === parts[1])
    trail.push({
      key: 'module',
      text: (module || {}).text || prettify(parts[1]),
      to: parts.length > 2 ? `/modules/${parts[1]}` : undefined,
      items,
    })
    if (parts.length > 2) trail.push({ key: 'page', text: leaf, items: null })
    return trail
  }

  if (parts[0] === 'api' && parts[1] === 'packages' && parts[2] && !isComponentRef) {
    const pkg = parts[2]
    const slug = pkg.replace(/^druxt-/, '')
    const known = packages.includes(slug)
    // The API menu knows each package's real landing page: a package
    // without an index points at its first reference page instead.
    const entry = ((menu.find((item) => toOf(item) === '/api') || {}).children || []).find((child) => {
      const to = toOf(child)
      return to === `/api/packages/${pkg}` || to.startsWith(`/api/packages/${pkg}/`)
    })
    trail.push({
      key: 'pkg',
      text: known ? prettify(slug) : pkg,
      to: parts.length > 3 ? toOf(entry) || undefined : undefined,
      // The generated api tree keys packages by unprefixed slug.
      items: known ? modules.map((m) => ({ text: m.title, to: `/api/packages/${m.dir.split('/')[2]}` })) : null,
    })
    // Intermediate API directories have no document behind them.
    if (parts.length > 4) trail.push({ key: 'bucket', text: prettify(parts[3]), items: null })
    if (parts.length > 3) trail.push({ key: 'page', text: leaf, items: null })
    return trail
  }

  // Any other generated page: its section's pages are its neighbours.
  const items = (section.children || [])
    .map((child) => ({ text: child.text, to: toOf(child) }))
    .filter((child) => child.to && child.to.replace(/\/$/, '') !== toOf(section).replace(/\/$/, ''))
  return trail.concat([{ key: 'page', text: leaf, items: items.length ? items : null }])
}
