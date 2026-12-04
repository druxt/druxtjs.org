/** The first path segment, which is the documentation section. */
export const sectionOf = (path) => path.split('/').filter(Boolean)[0] || ''

/** The paragraph types a documentation page is built from. */
export const PARAGRAPH_TYPES = ['docs_callout', 'docs_code', 'docs_diagram', 'docs_image', 'docs_issue_list', 'docs_layout_section', 'docs_live_example', 'docs_mcp_install', 'docs_rich_text', 'docs_section_list', 'docs_text']

/** Everything the page's body renders, fetched with the page in one request. */
const INCLUDE = ['field_content', 'field_content.field_media', 'field_content.field_media.field_media_image']

/** What this module reads from the page itself, beyond its display. */
const PAGE_FIELDS = ['title', 'field_toc', 'moderation_state', 'drupal_internal__nid', 'field_next', 'field_section', 'field_is_landing']

/**
 * The pages to read after this one, from the page's `field_next` links.
 *
 * A link to a page on this site (`entity:node/N`) is resolved to that page as
 * it is now, title and description included, so a rename or a move follows.
 * Any other link, a generated API page say, is shown with the text the editor
 * gave it. The order is the editor's.
 *
 * @param {object} store - The Vuex store with the Druxt modules.
 * @param {object[]} links - The `field_next` value: `{ uri, title, resolvable_uri }` each.
 * @returns {Promise<{ text: string, to: string, description: string }[]>} The next steps.
 */
export const nextSteps = async (store, links) => {
  const items = (links || []).map((link) => {
    const nid = /^entity:node\/(\d+)$/.exec(link.uri || '')
    return { text: link.title || '', to: link.resolvable_uri || '', description: '', nid: nid ? Number(nid[1]) : null }
  })
  const nids = items.map((item) => item.nid).filter(Boolean)
  if (nids.length) {
    const query = {
      'filter[nid][condition][path]': 'drupal_internal__nid',
      'filter[nid][condition][operator]': 'IN',
      'fields[node--doc_page]': 'title,field_description,path,drupal_internal__nid',
    }
    nids.forEach((nid, index) => (query[`filter[nid][condition][value][${index}]`] = nid))
    // A lookup that fails leaves the links as the editor stored them, title
    // and path, rather than failing the page.
    const collection = await store.dispatch('druxt/getCollection', { type: 'node--doc_page', query }).catch(() => null)
    const pages = new Map(((collection && collection.data) || []).map((page) => [page.attributes.drupal_internal__nid, page.attributes]))
    for (const item of items) {
      const page = item.nid && pages.get(item.nid)
      if (!page) continue
      item.text = page.title
      item.description = page.field_description || ''
      if (page.path && page.path.alias) item.to = page.path.alias
    }
  }
  return items.filter((item) => item.to).map(({ text, to, description }) => ({ text, to, description }))
}

/** What Layout Paragraphs reads from every paragraph, whatever its display. */
const PARAGRAPH_FIELDS = ['behavior_settings']

/** The fields a display renders, from its generated schema. */
const displayFields = async (schema, type, mode) => {
  const { fields = [] } = await schema.import(`${type}--${mode}--view`)
  return fields.map((field) => field.id)
}

/**
 * The page request: the body's paragraphs, media and files included, and
 * each type trimmed to what its display renders. Druxt's own requests ask
 * for the same fields (`druxt.entity.query.schema` in nuxt.config.js), so
 * they find the page's resources complete in the store.
 *
 * A versioned view (a draft or an older revision) is requested whole, and
 * without its includes: a JSON:API include always returns the default revision, so a
 * paragraph changed in that revision would come back published. Left out,
 * each paragraph is fetched on its own at the revision the node names, by the
 * page's body.
 *
 * A query object, the form the Druxt store takes, rather than the query
 * builder: the root tests import this file without the app's packages.
 *
 * @param {object} schema - The `$druxtSchema` plugin.
 * @param {object} [options] - Options.
 * @param {boolean} [options.versioned] - Whether the page is read at a non-published revision.
 * @returns {Promise<{ include?: string, fields: Object<string, string> }>} The query.
 */
export const pageQuery = async (schema, { versioned = false } = {}) => {
  const fields = {
    'media--image': ['name', ...(await displayFields(schema, 'media--image', 'default'))].join(','),
  }
  // A versioned view asks for the whole page rather than the fields it
  // renders. The Druxt store answers a sparse request from the copy it holds
  // and asks Drupal only for the fields it is missing, which for a page it
  // already has is none: it then sends `fields[node--doc_page]=undefined`,
  // Drupal answers 400, the store swallows it and returns the copy it had,
  // which is the revision the reader just left.
  if (!versioned) {
    fields['node--doc_page'] = [...PAGE_FIELDS, ...(await displayFields(schema, 'node--doc_page', 'full'))].join(',')
  }
  for (const bundle of PARAGRAPH_TYPES) {
    const type = `paragraph--${bundle}`
    fields[type] = [...PARAGRAPH_FIELDS, ...(await displayFields(schema, type, 'default'))].join(',')
  }
  return versioned ? { fields } : { include: INCLUDE.join(','), fields }
}

/**
 * Drops a revision selection that belongs to the page being left.
 *
 * `id:<vid>` names a revision of one node, and the selection is one value for
 * the whole app. Carried to the next page it asks for a revision that page does
 * not have, and the page fails to load. `published` and `working-copy` name a
 * view every page has, so they are kept. The history goes either way: it is the
 * previous page's.
 *
 * @param {object} store - The Vuex store.
 * @param {string} uuid - The page being read.
 */
const leaveRevisionBehind = (store, uuid) => {
  const { page, version } = store.state.editor
  if (!page || page.uuid === uuid) return
  if (/^id:/.test(String(version))) store.commit('setEditorVersion', 'working-copy')
  store.commit('setEditorRevisions', [])
}

/** The statuses Drupal refuses a request with, rather than having no page. */
const REFUSALS = [401, 403]

/**
 * Drupal's refusal of a request, as the page's error, or null for any other.
 *
 * @param {object} [error] - The router's or the store's error, `{ statusCode, message }`.
 * @returns {{ statusCode: number, message: string }|null} The error to show.
 */
export const refusal = (error) => {
  const statusCode = Number((error || {}).statusCode)
  if (!REFUSALS.includes(statusCode)) return null
  return { statusCode, message: String(error.message || '') }
}

/**
 * Resolves a path through the Druxt router, and loads the page it names.
 *
 * Only what the page header, table of contents and footer need is read from
 * it here. The body renders through DruxtEntity. Its paragraphs, media and
 * files come in the same request, and the Druxt store keeps each included
 * resource, so every nested DruxtEntity finds its data already loaded.
 *
 * A path Drupal refuses to name, because the request's sign-in has expired
 * or may not read it, is not a missing page: it is answered with Drupal's
 * status, as `{ error }`, so the page says so rather than "not found".
 *
 * @param {object} store - The Vuex store with the Druxt modules.
 * @param {string} path - The route path.
 * @returns {Promise<object|null>} The page, `{ error }` when Drupal refused
 *   the request, or null when no page has the path.
 */
/**
 * The status a redirect from the page's path is sent with.
 *
 * A redirect saved in Drupal keeps the status Drupal saved it with, as
 * DruxtRouter's middleware sends it, so a temporary one is not cached by the
 * browser as permanent. Another spelling of the alias is the same page, for
 * good.
 *
 * @param {object} [route] - The router's route for the path.
 * @param {string} redirect - Where the router sends the request instead.
 * @returns {number} The redirect's HTTP status.
 */
const redirectStatus = (route, redirect) => {
  const [saved] = (route || {}).redirect || []
  if (!saved || saved.to !== redirect) return 301
  const status = Number(saved.status)
  return status >= 300 && status < 400 ? status : 302
}

export const fetchDrupalPage = async (store, path) => {
  const { route, redirect } = (await store.dispatch('druxtRouter/get', path)) || {}
  const refused = refusal((route || {}).error)
  if (refused) return { error: refused }
  const entity = route && !route.error && route.entity
  if (!entity || entity.type !== 'node') return null

  const type = `node--${entity.bundle}`
  // A signed-in editor reads the page at the toolbar's selected version, and
  // never from the store's cache, so switching version always re-fetches.
  // See plugins/working-copy.js and the editor store state.
  const editor = Boolean(store.$auth && store.$auth.loggedIn)
  if (editor) leaveRevisionBehind(store, entity.uuid)
  const versioned = editor && store.state.editor.version !== 'published'
  // The store answers a failed request with the document and its `error`,
  // `{ statusCode, message }`, as druxt 0.25.2 does.
  let failed = null
  const read = async (wanted) => {
    const query = await pageQuery(store.$druxtSchema, { versioned: wanted })
    const resource = await store.dispatch('druxt/getResource', { type, id: entity.uuid, query, bypassCache: editor })
    failed = (resource || {}).error || null
    return resource && (resource.data || resource)
  }

  let data = await read(versioned)
  // Drupal refuses a revision this account may not read, or has none at the
  // version asked for. The published page is the one every reader may see,
  // so it is shown instead of an error, and the toolbar is put back to the
  // version being shown. Any other failure is the page's, not the version's.
  if (versioned && (!data || !data.attributes) && [403, 404].includes(Number((failed || {}).statusCode))) {
    store.commit('setEditorVersion', 'published')
    data = await read(false)
  }
  if (!data || !data.attributes) {
    const refusedPage = refusal(failed)
    if (refusedPage) return { error: refusedPage }
    // The path named a page that Drupal no longer holds, such as one deleted
    // since the path was looked up: no page, as a path with none is.
    if (Number((failed || {}).statusCode) === 404) return null
    throw new Error(`Drupal returned no ${type} for ${path}${failed ? `: ${failed.statusCode} ${failed.message}` : ''}`)
  }

  // What the editor toolbar needs to name and switch this page's revisions.
  if (editor) {
    store.commit('setEditorPage', {
      // The route this page answers. One store value serves every route, so
      // without it the bar keeps naming the page the reader has left on every
      // page Drupal does not hold.
      path,
      uuid: entity.uuid,
      // The JSON:API resource type, not the router's entity type: the bar
      // asks Drupal for this page's operations by it.
      type,
      // The editor bar names the page, so it carries the title too.
      title: data.attributes.title || null,
      nid: data.attributes.drupal_internal__nid || null,
      moderationState: data.attributes.moderation_state || null,
    })
  }

  return {
    path,
    // Where the router sends this request instead: Drupal's redirect for it,
    // or its alias when the path only differs from the alias in case.
    redirect: redirect || null,
    redirectStatus: redirect ? redirectStatus(route, redirect) : null,
    type,
    uuid: entity.uuid,
    title: data.attributes.title,
    description: data.attributes.field_description || '',
    toc: data.attributes.field_toc || [],
    moderationState: data.attributes.moderation_state || null,
    // The editor's "Where to go next" links, as Drupal holds them; the page
    // resolves them with nextSteps().
    next: data.attributes.field_next || [],
    // The section's term id, which the landing's list of pages is filtered on.
    sectionId: (((data.relationships || {}).field_section || {}).data || {}).meta?.drupal_internal__target_id || null,
    isLanding: Boolean(data.attributes.field_is_landing),
  }
}
