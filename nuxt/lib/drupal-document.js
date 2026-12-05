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
