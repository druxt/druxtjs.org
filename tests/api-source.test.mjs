// The source link on a generated API page, which is rebuilt from the content
// path because docgen writes no source path into the page.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const { apiSourceUrl, repositoryLinks } = await import('../nuxt/utils/api-source.js')

const REF = 'e7bddfe32f5c00083a4eb650f1106414279442d3'
const REPO = `https://github.com/druxt/druxt.js/blob/${REF}/packages`

describe('apiSourceUrl', () => {
  test('points a component at its .vue file, under src/', () => {
    assert.equal(
      apiSourceUrl('/api/packages/entity/components', 'DruxtField', REF),
      `${REPO}/entity/src/components/DruxtField.vue`
    )
  })

  test('keeps a nested component directory', () => {
    assert.equal(
      apiSourceUrl('/api/packages/entity/components/fields', 'DruxtFieldImage', REF),
      `${REPO}/entity/src/components/fields/DruxtFieldImage.vue`
    )
  })

  test('uses .js for every bucket that is not components', () => {
    for (const [dir, slug, expected] of [
      ['/api/packages/druxt/stores', 'druxt', 'druxt/src/stores/druxt.js'],
      ['/api/packages/entity/mixins', 'field', 'entity/src/mixins/field.js'],
      ['/api/packages/menu/typedefs', 'menuOptions', 'menu/src/typedefs/menuOptions.js'],
      ['/api/packages/schema/utils', 'schema', 'schema/src/utils/schema.js'],
      ['/api/packages/druxt/nuxt', 'index', 'druxt/src/nuxt/index.js'],
    ]) {
      assert.equal(apiSourceUrl(dir, slug, REF), `${REPO}/${expected}`, slug)
    }
  })

  test('handles the files that sit directly in src/', () => {
    for (const [slug, expected] of [
      ['index', 'entity/src/index.js'],
      ['nuxtModule', 'entity/src/nuxtModule.js'],
    ]) {
      assert.equal(apiSourceUrl('/api/packages/entity', slug, REF), `${REPO}/${expected}`, slug)
    }
  })

  test('puts the changelog beside src/, not inside it', () => {
    assert.equal(
      apiSourceUrl('/api/packages/entity', 'CHANGELOG', REF),
      `${REPO}/entity/CHANGELOG.md`
    )
  })

  test('points a directory index page at the directory, which has no file of its own', () => {
    assert.equal(
      apiSourceUrl('/api/packages/router/components', 'index', REF),
      `https://github.com/druxt/druxt.js/tree/${REF}/packages/router/src/components`
    )
  })

  test('has no link for a page outside the packages tree', () => {
    assert.equal(apiSourceUrl('/api', 'README', REF), null)
    assert.equal(apiSourceUrl('', 'README', REF), null)
    assert.equal(apiSourceUrl('/api/packages/entity', '', REF), null)
  })
})

describe('apiSourceUrl without a ref', () => {
  test('links at HEAD, which GitHub resolves to the default branch', () => {
    assert.equal(
      apiSourceUrl('/api/packages/entity', 'CHANGELOG'),
      'https://github.com/druxt/druxt.js/blob/HEAD/packages/entity/CHANGELOG.md'
    )
  })
})

describe('the generated source links', () => {
  // docgen links each deprecation and API page to DRUXT_DOCS_REF, or to HEAD
  // without it, and HEAD moves on after the release the pages describe.
  const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8')

  test('point at the docgen commit in a local build', () => {
    assert.match(
      read('scripts/docs-generate.sh'),
      /env DRUXT_DOCS_REF="\$ref" node packages\/docgen\/bin\/druxt-docgen\.js/
    )
  })

  test('point at the docgen commit in the image build', () => {
    assert.match(
      read('lagoon/nuxt.dockerfile'),
      /DRUXT_DOCS_REF="\$\(git -C \/src rev-parse HEAD\)" node packages\/docgen\/bin\/druxt-docgen\.js/
    )
  })
})

describe('the contributing guide', () => {
  // docgen copies it into how-to/ and says nothing when that folder is
  // missing, as it is in a fresh destination.
  test('has a folder to be copied into, and the image build stops without it', () => {
    const image = readFileSync(new URL('../lagoon/nuxt.dockerfile', import.meta.url), 'utf8')
    assert.match(
      image,
      /mkdir -p \/generated\/how-to[^]*druxt-docgen\.js --destination \/generated[^]*test -s \/generated\/how-to\/contributing\.md/
    )
  })

  // It is druxt.js's own CONTRIBUTING.md, whose links are to files beside it.
  test("has its links to druxt.js's files pointed at the repository", () => {
    const link = (href) => ({
      type: 'element',
      tag: 'a',
      props: { href },
      children: [{ type: 'text', value: 'x' }],
    })
    const linksOf = (node) => [
      ...(node.props && node.props.href ? [node.props.href] : []),
      ...(node.children || []).flatMap(linksOf),
    ]
    const body = {
      type: 'root',
      children: [
        {
          type: 'element',
          tag: 'p',
          props: {},
          children: ['AGENTS.md', './RELEASING.md', '.agents/skills/add-changeset/SKILL.md'].map(
            link
          ),
        },
        ...['#jest', '/how-to/proxy', 'https://jestjs.io', 'mailto:a@example.com'].map(link),
      ],
    }
    assert.deepEqual(linksOf(repositoryLinks(body, REF)), [
      `https://github.com/druxt/druxt.js/blob/${REF}/AGENTS.md`,
      `https://github.com/druxt/druxt.js/blob/${REF}/RELEASING.md`,
      `https://github.com/druxt/druxt.js/blob/${REF}/.agents/skills/add-changeset/SKILL.md`,
      '#jest',
      '/how-to/proxy',
      'https://jestjs.io',
      'mailto:a@example.com',
    ])
    assert.equal(
      body.children[0].children[0].props.href,
      'AGENTS.md',
      'the document itself is left as it was'
    )
  })
})
