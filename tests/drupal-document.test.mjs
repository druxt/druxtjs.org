// The authored pages come from Drupal through the router: what the page
// component reads from the answer, and when a request's spelling differs
// from the alias.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'

import { readdirSync } from 'node:fs'

const { PARAGRAPH_TYPES, fetchDrupalPage, nextSteps, pageQuery, refusal, sectionOf } = await import(
  '../nuxt/lib/drupal-document.js'
)

// The generated display schemas: a field or two per display, a bare layout section.
const SCHEMAS = {
  'node--doc_page--full--view': ['field_description', 'field_content'],
  'media--image--default--view': ['field_media_image'],
  'paragraph--docs_layout_section--default--view': [],
}
const schema = {
  import: async (name) => ({
    fields: (SCHEMAS[name] || [name.split('--')[1].replace('docs_', 'field_')]).map((id) => ({
      id,
    })),
  }),
}

// The router store's answer: the route, and where it sends the request instead.
const store = (route, redirect, resource, calls = []) => ({
  $druxtSchema: schema,
  dispatch: async (action, payload) => {
    calls.push({ action, payload })
    return action === 'druxtRouter/get' ? { route, redirect } : resource
  },
})
const page = { entity: { type: 'node', bundle: 'doc_page', uuid: 'u-1' } }
const node = {
  data: {
    attributes: { title: 'Getting started', field_description: 'Start here.', field_toc: [] },
  },
}

describe('fetchDrupalPage', () => {
  test('reads the page, with no redirect when the path is the alias', async () => {
    const doc = await fetchDrupalPage(store(page, false, node), '/tutorials/getting-started')
    assert.equal(doc.path, '/tutorials/getting-started')
    assert.equal(doc.redirect, null)
    assert.equal(doc.type, 'node--doc_page')
    assert.equal(doc.title, 'Getting started')
    assert.equal(doc.description, 'Start here.')
  })

  test('carries the redirect the router gives for another spelling of the alias', async () => {
    const doc = await fetchDrupalPage(
      store(page, '/tutorials/getting-started', node),
      '/Tutorials/Getting-Started'
    )
    assert.equal(doc.redirect, '/tutorials/getting-started')
    // Another spelling of the alias is the same page, for good.
    assert.equal(doc.redirectStatus, 301)
  })

  test('sends a redirect saved in Drupal with the status Drupal saved it with', async () => {
    // Drupal's redirect, as the router hands it over with the page it reaches.
    const moved = (status) => ({
      ...page,
      redirect: [{ from: '/how-to/old', to: '/how-to/new', status }],
    })
    const temporary = await fetchDrupalPage(store(moved('302'), '/how-to/new', node), '/how-to/old')
    assert.equal(temporary.redirect, '/how-to/new')
    assert.equal(temporary.redirectStatus, 302)
    const permanent = await fetchDrupalPage(store(moved('301'), '/how-to/new', node), '/how-to/old')
    assert.equal(permanent.redirectStatus, 301)
    // A status no redirect can have is sent as a temporary one.
    const odd = await fetchDrupalPage(store(moved('200'), '/how-to/new', node), '/how-to/old')
    assert.equal(odd.redirectStatus, 302)
  })

  test('asks for the page with its body included, each type trimmed to its display', async () => {
    const calls = []
    await fetchDrupalPage(store(page, false, node, calls), '/tutorials/getting-started')
    const { payload } = calls.find((call) => call.action === 'druxt/getResource')
    const { include, fields } = payload.query
    assert.equal(payload.type, 'node--doc_page')
    assert.equal(payload.id, 'u-1')
    assert.equal(
      include,
      'field_content,field_content.field_media,field_content.field_media.field_media_image'
    )
    // What the page reads itself, then what its display renders.
    assert.equal(
      fields['node--doc_page'],
      'title,field_toc,moderation_state,drupal_internal__nid,field_next,field_section,field_is_landing,field_description,field_content'
    )
    assert.equal(fields['paragraph--docs_text'], 'behavior_settings,field_text')
    assert.equal(fields['paragraph--docs_layout_section'], 'behavior_settings')
    assert.equal(fields['media--image'], 'name,field_media_image')
    // The file is read whole: its wrapper asks for it without a field list.
    assert.equal(fields['file--file'], undefined)
  })

  test('is null for anything that is not a node', async () => {
    assert.equal(await fetchDrupalPage(store({ error: true }), '/nope'), null)
    assert.equal(
      await fetchDrupalPage(store({ entity: { type: 'taxonomy_term' } }), '/tags/x'),
      null
    )
  })

  test("answers Drupal's refusal of the path with its status, not as a missing page", async () => {
    // The router's route when Drupal refuses an expired sign-in's request.
    const expired = { error: { statusCode: 401, message: 'Unauthorized' } }
    assert.deepEqual(await fetchDrupalPage(store(expired), '/how-to/proxy'), {
      error: { statusCode: 401, message: 'Unauthorized' },
    })
    const forbidden = { error: { statusCode: 403, message: 'Forbidden' } }
    assert.equal((await fetchDrupalPage(store(forbidden), '/how-to/proxy')).error.statusCode, 403)
    // A path Drupal has no page for is still not found.
    assert.equal(
      await fetchDrupalPage(store({ error: { statusCode: 404, message: 'Not Found' } }), '/nope'),
      null
    )
  })

  test("answers a refused read of the page with the store's error", async () => {
    const refused = { error: { statusCode: 401, message: 'The access token is invalid' } }
    assert.deepEqual(
      await fetchDrupalPage(store(page, false, refused), '/tutorials/getting-started'),
      {
        error: { statusCode: 401, message: 'The access token is invalid' },
      }
    )
  })

  test('still throws for a read that failed for any other reason, and names the failure', async () => {
    const down = { error: { statusCode: 500, message: 'connect ECONNREFUSED' } }
    await assert.rejects(
      fetchDrupalPage(store(page, false, down), '/tutorials/getting-started'),
      /Drupal returned no node--doc_page for \/tutorials\/getting-started: 500 connect ECONNREFUSED/
    )
    // An empty resource, with no error to name.
    await assert.rejects(
      fetchDrupalPage(store(page, false, {}), '/tutorials/getting-started'),
      /Drupal returned no node--doc_page/
    )
  })

  test('carries the next-step links, the section and whether it is the landing', async () => {
    const landing = {
      data: {
        attributes: {
          title: 'How-to guides',
          field_is_landing: true,
          field_next: [
            { uri: 'entity:node/2', title: 'Caching', resolvable_uri: '/how-to/caching' },
          ],
        },
        relationships: {
          field_section: { data: { meta: { drupal_internal__target_id: 2 } } },
        },
      },
    }
    const doc = await fetchDrupalPage(store(page, false, landing), '/how-to')
    assert.equal(doc.isLanding, true)
    assert.equal(doc.sectionId, 2)
    assert.equal(doc.next.length, 1)
    // A page with none of them.
    const plain = await fetchDrupalPage(store(page, false, node), '/tutorials/getting-started')
    assert.deepEqual([plain.isLanding, plain.sectionId, plain.next], [false, null, []])
  })
})

// The links an editor lists under "Where to go next": a page on this site is
// shown as it is now, anything else as the editor wrote it.
describe('nextSteps', () => {
  const links = [
    { uri: 'entity:node/2', title: 'Old caching title', resolvable_uri: '/how-to/caching' },
    {
      uri: 'internal:/api/packages/schema',
      title: 'DruxtSchema API reference',
      resolvable_uri: '/api/packages/schema',
    },
    { uri: 'entity:node/9', title: 'Gone', resolvable_uri: '/how-to/gone' },
    {
      uri: 'https://demo.druxtjs.org',
      title: 'The demo site',
      resolvable_uri: 'https://demo.druxtjs.org',
    },
  ]
  const pages = {
    data: [
      {
        attributes: {
          drupal_internal__nid: 2,
          title: 'Caching',
          field_description: 'Drupal decides.',
          path: { alias: '/how-to/caching-now' },
        },
      },
    ],
  }

  test('resolves a page link to the page as it is now, in one request, and keeps other links', async () => {
    const calls = []
    const store = { dispatch: async (action, payload) => (calls.push({ action, payload }), pages) }
    const items = await nextSteps(store, links)
    assert.equal(calls.length, 1)
    assert.equal(calls[0].action, 'druxt/getCollection')
    assert.equal(calls[0].payload.type, 'node--doc_page')
    assert.equal(calls[0].payload.query['filter[nid][condition][operator]'], 'IN')
    assert.deepEqual(
      [
        calls[0].payload.query['filter[nid][condition][value][0]'],
        calls[0].payload.query['filter[nid][condition][value][1]'],
      ],
      [2, 9]
    )
    assert.deepEqual(items, [
      { text: 'Caching', to: '/how-to/caching-now', description: 'Drupal decides.' },
      { text: 'DruxtSchema API reference', to: '/api/packages/schema', description: '' },
      // A page that no longer answers keeps its stored path and text.
      { text: 'Gone', to: '/how-to/gone', description: '' },
      // An absolute URL is kept whole, for the component to open as a link out.
      { text: 'The demo site', to: 'https://demo.druxtjs.org', description: '' },
    ])
  })

  test('keeps the stored title and path of every link when the lookup fails', async () => {
    const store = {
      dispatch: async () => {
        throw new Error('503')
      },
    }
    assert.deepEqual(await nextSteps(store, links), [
      { text: 'Old caching title', to: '/how-to/caching', description: '' },
      { text: 'DruxtSchema API reference', to: '/api/packages/schema', description: '' },
      { text: 'Gone', to: '/how-to/gone', description: '' },
      { text: 'The demo site', to: 'https://demo.druxtjs.org', description: '' },
    ])
  })

  test('asks nothing without page links, and is empty without links', async () => {
    const store = { dispatch: async () => assert.fail('no request expected') }
    assert.deepEqual(await nextSteps(store, [links[1]]), [
      { text: 'DruxtSchema API reference', to: '/api/packages/schema', description: '' },
    ])
    assert.deepEqual(await nextSteps(store, []), [])
    assert.deepEqual(await nextSteps(store, undefined), [])
  })
})

// A revision id names a revision of one node. The selection is one value for
// the whole app, so carrying `id:52` from the page it was chosen on to the next
// page asked Drupal for a revision that page does not have, and every page
// after it failed to load until the editor changed the selection back.
describe('fetchDrupalPage, signed in, moving between pages', () => {
  /** A store for a signed-in editor, carrying the editor state and its commits. */
  const editorStore = (uuid, editor, calls = []) => ({
    $druxtSchema: schema,
    $auth: { loggedIn: true },
    state: { editor },
    commit: (name, payload) => {
      calls.push({ commit: name, payload })
      if (name === 'setEditorVersion') editor.version = payload || 'published'
      if (name === 'setEditorPage') editor.page = payload || null
      if (name === 'setEditorRevisions') editor.revisions = payload || []
    },
    dispatch: async (action, payload) => {
      calls.push({ action, payload })
      return action === 'druxtRouter/get'
        ? { route: { entity: { type: 'node', bundle: 'doc_page', uuid } }, redirect: false }
        : node
    },
  })

  test('a revision id chosen on another page is dropped', async () => {
    const calls = []
    const editor = { version: 'id:52', revisions: [{ vid: 52 }], page: { uuid: 'u-1' } }
    await fetchDrupalPage(editorStore('u-2', editor, calls), '/how-to/other')

    assert.equal(editor.version, 'working-copy', 'back to the page-independent default')
    assert.deepEqual(editor.revisions, [], "and not the previous page's history")
    const { payload } = calls.find((call) => call.action === 'druxt/getResource')
    assert.equal(payload.query.include, undefined, 'still the versioned query shape')
  })

  test('a revision id is kept on the page it was chosen on', async () => {
    const editor = { version: 'id:52', revisions: [{ vid: 52 }], page: { uuid: 'u-1' } }
    await fetchDrupalPage(editorStore('u-1', editor), '/tutorials/getting-started')

    assert.equal(editor.version, 'id:52')
    assert.deepEqual(editor.revisions, [{ vid: 52 }])
  })

  test('a view that belongs to no single page survives the move', async () => {
    for (const version of ['working-copy', 'published']) {
      const editor = { version, revisions: [], page: { uuid: 'u-1' } }
      await fetchDrupalPage(editorStore('u-2', editor), '/how-to/other')
      assert.equal(editor.version, version)
    }
  })

  test('the first page an editor opens keeps the default view', async () => {
    const editor = { version: 'working-copy', revisions: [], page: null }
    await fetchDrupalPage(editorStore('u-1', editor), '/tutorials/getting-started')
    assert.equal(editor.version, 'working-copy')
  })

  // One store value serves every route, and only a Drupal page writes it, so
  // without the path on it the editor bar went on naming, and offering
  // operations on, the page the reader had left.
  test('the page carries the route it answers', async () => {
    const editor = { version: 'published', revisions: [], page: null }
    await fetchDrupalPage(editorStore('u-1', editor), '/tutorials/getting-started')
    assert.equal(editor.page.path, '/tutorials/getting-started')

    await fetchDrupalPage(editorStore('u-2', editor), '/how-to/other')
    assert.equal(editor.page.path, '/how-to/other', 'and it moves with the reader')
  })
})

// A contributor may read only their own unpublished work, so Drupal refuses
// the latest revision of somebody else's draft. The Druxt store answers that
// refusal with the failed document, `{ error: { statusCode: 403 } }`, which
// read as "no such page" and sent the reader to the error page instead of the
// published page that is right there.
describe('fetchDrupalPage, when the working copy is refused', () => {
  const forbidden = {
    error: { statusCode: 403, message: 'The current user is not allowed to view this revision.' },
  }
  const denied = (uuid, editor, calls = [], failure = forbidden) => ({
    $druxtSchema: schema,
    $auth: { loggedIn: true },
    state: { editor },
    commit: (name, payload) => {
      calls.push({ commit: name, payload })
      if (name === 'setEditorVersion') editor.version = payload || 'published'
    },
    dispatch: async (action, payload) => {
      calls.push({ action, payload })
      if (action === 'druxtRouter/get') {
        return { route: { entity: { type: 'node', bundle: 'doc_page', uuid } }, redirect: false }
      }
      // Denied while a version is asked for; the published default is readable.
      return payload.query.include ? node : failure
    },
  })

  test('falls back to the published page rather than failing', async () => {
    const calls = []
    const editor = { version: 'working-copy', revisions: [], page: null }
    const doc = await fetchDrupalPage(denied('u-1', editor, calls), '/tutorials/getting-started')

    assert.equal(doc.title, 'Getting started')
    assert.equal(editor.version, 'published', 'and the toolbar says which version this is')
    const fetches = calls.filter((call) => call.action === 'druxt/getResource')
    assert.equal(fetches.length, 2, 'the working copy, then the published page')
    assert.equal(
      fetches[1].payload.query.include,
      'field_content,field_content.field_media,field_content.field_media.field_media_image'
    )
  })

  test('falls back from a version Drupal has none at, too', async () => {
    const editor = { version: 'working-copy', revisions: [], page: null }
    const missing = {
      error: { statusCode: 404, message: 'The requested revision does not exist.' },
    }
    const doc = await fetchDrupalPage(
      denied('u-1', editor, [], missing),
      '/tutorials/getting-started'
    )
    assert.equal(doc.title, 'Getting started')
    assert.equal(editor.version, 'published')
  })

  test('keeps the version when its read failed for another reason, and says so', async () => {
    const editor = { version: 'working-copy', revisions: [], page: null }
    const down = { error: { statusCode: 500, message: 'connect ECONNREFUSED' } }
    await assert.rejects(
      () => fetchDrupalPage(denied('u-1', editor, [], down), '/tutorials/getting-started'),
      /500 connect ECONNREFUSED/
    )
    assert.equal(editor.version, 'working-copy', 'an outage is not shown as the published page')
  })

  test('a page Drupal no longer holds is no page, rather than a failure', async () => {
    const editor = { version: 'published', revisions: [], page: null }
    const store = {
      $druxtSchema: schema,
      $auth: { loggedIn: true },
      state: { editor },
      commit: () => {},
      dispatch: async (action) =>
        action === 'druxtRouter/get'
          ? { route: { entity: { type: 'node', bundle: 'doc_page', uuid: 'u-9' } } }
          : { error: { statusCode: 404, message: 'The requested resource does not exist.' } },
    }
    assert.equal(await fetchDrupalPage(store, '/gone'), null)
  })
})

describe('PARAGRAPH_TYPES', () => {
  test('names every paragraph type this site has a view wrapper for', () => {
    const wrappers = readdirSync(
      new URL('../nuxt/components/druxt/entity/paragraph/', import.meta.url)
    )
      .filter((name) => name.endsWith('DefaultView.vue'))
      .map((name) =>
        name
          .replace('DefaultView.vue', '')
          .replace(/([a-z])([A-Z])/g, '$1_$2')
          .toLowerCase()
      )
    assert.ok(wrappers.length >= 5, `found ${wrappers.length} wrappers`)
    for (const bundle of wrappers)
      assert.ok(PARAGRAPH_TYPES.includes(bundle), `${bundle} is missing from PARAGRAPH_TYPES`)
  })

  test('pageQuery asks the schema plugin for each type once, by its display', async () => {
    const asked = []
    await pageQuery({
      import: async (name) => {
        asked.push(name)
        return { fields: [] }
      },
    })
    assert.ok(asked.includes('node--doc_page--full--view'))
    assert.ok(asked.includes('paragraph--docs_code--default--view'))
    assert.equal(new Set(asked).size, asked.length)
  })
})

describe('sectionOf', () => {
  test('is the first segment', () => {
    assert.equal(sectionOf('/how-to/proxy'), 'how-to')
    assert.equal(sectionOf('/'), '')
  })
})

describe('refusal', () => {
  test('is the error for a 401 or 403, and null for anything else', () => {
    assert.deepEqual(refusal({ statusCode: 401, message: 'x' }), { statusCode: 401, message: 'x' })
    assert.deepEqual(refusal({ statusCode: '403' }), { statusCode: 403, message: '' })
    for (const error of [undefined, null, {}, { statusCode: 404 }, { statusCode: 500 }, true]) {
      assert.equal(refusal(error), null, JSON.stringify(error))
    }
  })
})
