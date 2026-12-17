// Unit tests for the workspace an editor reads the site in: the cookie that
// keeps the choice, and the rule that puts the header on a request.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'

const require = createRequire(import.meta.url)
const {
  COOKIE,
  HEADER,
  applyWorkspace,
  hasBearer,
  hasToken,
  isContentRequest,
  isWorkspaceId,
  readIn,
  readWorkspace,
  workspaceCookie,
} = require('../nuxt/lib/workspace.js')

const BASE = 'https://cms.example.org'
const editor = (url, workspace = 'stage', baseURL = BASE) =>
  applyWorkspace({}, { signedIn: true, workspace, url, baseURL })

describe('the header', () => {
  test("goes on a signed-in editor's content requests", () => {
    for (const url of [
      '/jsonapi/node/doc_page/aed81db3-eb95-586d-8f04-fdac6bfa3482',
      '/jsonapi/node/doc_page?filter[status]=1',
      `${BASE}/jsonapi/paragraph/docs_text`,
      '/router/translate-path?path=/how-to',
      '/druxt-docs/doc-page/aed81db3-eb95-586d-8f04-fdac6bfa3482/revisions',
    ]) {
      assert.deepEqual(editor(url), { [HEADER]: 'stage' }, url)
    }
  })

  test("never goes on a reader's request, whatever their cookie says", () => {
    const headers = applyWorkspace(
      {},
      { signedIn: false, workspace: 'stage', url: '/jsonapi/node/doc_page', baseURL: BASE }
    )
    assert.deepEqual(headers, {})
  })

  test("is taken off a reader's request that arrives carrying it", () => {
    const headers = applyWorkspace(
      { 'x-druxt-workspace': 'stage', Accept: 'x' },
      { signedIn: false, workspace: null, url: '/jsonapi', baseURL: BASE }
    )
    assert.deepEqual(headers, { Accept: 'x' })
  })

  test('stays off requests that are not for content, and off other hosts', () => {
    for (const url of [
      '/oauth/token',
      '/oauth/userinfo',
      '/user/login',
      'https://api.umami.demo.druxtjs.org/jsonapi',
      '/umami/jsonapi',
      '/jsonapi-other',
    ]) {
      assert.deepEqual(editor(url), {}, url)
    }
  })

  test('stays off when live is chosen or the id could not be one', () => {
    for (const workspace of [null, '', 'Stage', '../stage', 'a b']) {
      assert.deepEqual(editor('/jsonapi/node/doc_page', workspace), {}, String(workspace))
    }
  })
})

describe('the cookie', () => {
  test('keeps a choice for thirty days, and clears it for live', () => {
    assert.equal(workspaceCookie('stage'), `${COOKIE}=stage; Path=/; Max-Age=2592000; SameSite=Lax`)
    assert.equal(
      workspaceCookie('stage', true),
      `${COOKIE}=stage; Path=/; Max-Age=2592000; SameSite=Lax; Secure`
    )
    assert.equal(workspaceCookie(null), `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`)
    assert.equal(workspaceCookie('../x'), `${COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`)
  })

  test('is read from a Cookie header or document.cookie, and only a valid id counts', () => {
    assert.equal(readWorkspace(`auth.strategy=x; ${COOKIE}=stage; other=1`), 'stage')
    assert.equal(readWorkspace(`${COOKIE}=`), null)
    assert.equal(readWorkspace(`${COOKIE}=Stage`), null)
    assert.equal(readWorkspace(`${COOKIE}=%E0%A4%A`), null)
    assert.equal(readWorkspace(`x${COOKIE}=stage`), null)
    assert.equal(readWorkspace(undefined), null)
  })
})

test('a workspace id is a machine name, or the UUID Workspaces Extra gives a new one', () => {
  assert.equal(isWorkspaceId('release_2_0'), true)
  assert.equal(isWorkspaceId('1d0167cd-101b-498a-9827-d060f1c260f9'), true)
  for (const id of ['', 'Stage', 'a b', 'a/b', 'a'.repeat(129), 7, null])
    assert.equal(isWorkspaceId(id), false, String(id))
  assert.equal(isContentRequest('/jsonapi'), true)
})

test('a bearer token is found on the request or in the merged defaults', () => {
  assert.equal(hasBearer({ Authorization: 'Bearer abc' }), true)
  assert.equal(hasBearer({ common: { authorization: 'Bearer abc' }, get: {} }), true)
  for (const headers of [
    {},
    { common: {} },
    { Authorization: 'Bearer ' },
    { Authorization: 'Basic abc' },
    { common: { Authorization: false } },
  ]) {
    assert.equal(hasBearer(headers), false, JSON.stringify(headers))
  }
})

test("an editor's token counts from the headers or from the auth strategy", () => {
  const holding = (value) => ({ token: { get: () => value } })
  assert.equal(hasToken({ Authorization: 'Bearer abc' }), true)
  assert.equal(hasToken({}, holding('Bearer abc')), true)
  for (const strategy of [
    undefined,
    null,
    {},
    { token: {} },
    holding(false),
    holding('false'),
    holding(''),
    holding('  '),
  ]) {
    assert.equal(hasToken({}, strategy), false, JSON.stringify(strategy))
  }
})

describe('reading the site in a workspace', () => {
  const fakeStore = () => {
    const calls = []
    return {
      calls,
      commit: (type, payload) => calls.push(['commit', type, payload]),
      dispatch: async (type) => calls.push(['dispatch', type]),
    }
  }

  test('keeps the choice, then clears the caches so the page fetches again', async () => {
    const store = fakeStore()
    const cookies = []
    await readIn({ store, id: 'stage', setCookie: (cookie) => cookies.push(cookie), secure: true })
    assert.deepEqual(cookies, [workspaceCookie('stage', true)])
    assert.deepEqual(store.calls, [
      ['commit', 'setEditorWorkspace', 'stage'],
      ['dispatch', 'druxt/clearCache'],
    ])
  })

  test('reads live for null, or for an id that could not be one', async () => {
    for (const id of [null, 'Not a workspace']) {
      const store = fakeStore()
      const cookies = []
      await readIn({ store, id, setCookie: (cookie) => cookies.push(cookie) })
      assert.match(cookies[0], /Max-Age=0/)
      assert.deepEqual(store.calls[0], ['commit', 'setEditorWorkspace', null])
    }
  })
})
