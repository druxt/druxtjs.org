// The documentation sidebar collapses to a strip of icons. The server sends
// the same page to every reader, so the stored choice is applied by an inline
// script before first paint, and the styles read the attribute it sets.
//
//   node --test "tests/*.test.mjs"

import { describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'

const { SIDEBAR_KEY, sidebarMode, sidebarSnippet, readSidebar, saveSidebar, sidebarClip } =
  await import('../nuxt/utils/sidebar.js')

const read = (file) => readFileSync(new URL(`../nuxt/${file}`, import.meta.url), 'utf8')

// A document element and a localStorage, as far as the sidebar uses them.
const browser = ({ stored, pageDefault, mode, blocked = false } = {}) => {
  const attributes = {
    ...(pageDefault ? { 'data-sidebar-default': pageDefault } : {}),
    ...(mode ? { 'data-sidebar': mode } : {}),
  }
  const items = stored ? { [SIDEBAR_KEY]: stored } : {}
  const refuse = () => {
    throw new Error('storage is blocked')
  }
  return {
    attributes,
    items,
    document: {
      documentElement: {
        getAttribute: (name) => (name in attributes ? attributes[name] : null),
        setAttribute: (name, value) => {
          attributes[name] = value
        },
      },
    },
    // A browser that blocks storage refuses to hand the object over at all.
    get localStorage() {
      if (blocked) refuse()
      return {
        getItem: (key) => (key in items ? items[key] : null),
        setItem: (key, value) => {
          items[key] = value
        },
      }
    },
  }
}

const run = (options) => {
  const context = browser(options)
  vm.runInNewContext(sidebarSnippet(), context)
  return context.attributes['data-sidebar']
}

describe('sidebarMode', () => {
  test('the sidebar is expanded when nothing says otherwise', () => {
    assert.equal(sidebarMode(null, null), 'expanded')
    assert.equal(sidebarMode(undefined, undefined), 'expanded')
  })

  test('the stored choice is the mode', () => {
    assert.equal(sidebarMode('collapsed', null), 'collapsed')
    assert.equal(sidebarMode('expanded', null), 'expanded')
  })

  test('a page can start collapsed', () => {
    assert.equal(sidebarMode(null, 'collapsed'), 'collapsed')
  })

  test('the stored choice wins over the page', () => {
    assert.equal(sidebarMode('expanded', 'collapsed'), 'expanded')
    assert.equal(sidebarMode('collapsed', 'expanded'), 'collapsed')
  })

  test('a value that is neither mode counts as no value', () => {
    assert.equal(sidebarMode('gone', null), 'expanded')
    assert.equal(sidebarMode('gone', 'collapsed'), 'collapsed')
    assert.equal(sidebarMode(null, 'gone'), 'expanded')
  })
})

describe('the inline script', () => {
  test('sets the stored mode on the root element', () => {
    assert.equal(run({ stored: 'collapsed' }), 'collapsed')
    assert.equal(run({ stored: 'expanded' }), 'expanded')
  })

  test('sets expanded for a reader with nothing stored', () => {
    assert.equal(run(), 'expanded')
  })

  test("reads the page's default from the root element, and the stored choice wins", () => {
    assert.equal(run({ pageDefault: 'collapsed' }), 'collapsed')
    assert.equal(run({ pageDefault: 'collapsed', stored: 'expanded' }), 'expanded')
  })

  // A landing page starts collapsed for a reader whose browser blocks
  // storage too: there is no stored choice to wait for.
  test("sets the page's default when storage is blocked", () => {
    assert.equal(run({ blocked: true }), 'expanded')
    assert.equal(run({ blocked: true, pageDefault: 'collapsed' }), 'collapsed')
  })

  // The script runs again on a navigation. With storage blocked, the mode
  // the reader chose on this page load is only on the root element.
  test('keeps the mode the page has when storage is blocked', () => {
    assert.equal(run({ blocked: true, mode: 'collapsed' }), 'collapsed')
    assert.equal(run({ blocked: true, mode: 'expanded', pageDefault: 'collapsed' }), 'expanded')
  })

  test('closes over nothing, so it runs as the page ships it', () => {
    const snippet = sidebarSnippet()
    assert.ok(snippet.includes(`'${SIDEBAR_KEY}'`), 'names the storage key')
    assert.doesNotMatch(snippet, /SIDEBAR_|import|require/)
  })

  test('is in the page head configuration, unsanitised, ahead of the body', () => {
    const config = read('nuxt.config.js')
    const entry = /\{\s*hid: 'druxt-sidebar-init',[^}]*\}/.exec(config)?.[0] ?? ''
    assert.match(entry, /innerHTML: sidebarSnippet\(\)/)
    assert.match(entry, /pbody: true/)
    assert.match(config, /'druxt-sidebar-init': \['innerHTML'\]/)
  })
})

describe('the choice', () => {
  test('is read from the root element', () => {
    const collapsed = browser()
    collapsed.attributes['data-sidebar'] = 'collapsed'
    assert.equal(readSidebar(collapsed.document.documentElement), true)
    assert.equal(readSidebar(browser().document.documentElement), false)
  })

  test('is written to the root element and to storage', () => {
    const page = browser()
    saveSidebar(true, page)
    assert.equal(page.attributes['data-sidebar'], 'collapsed')
    assert.equal(page.items[SIDEBAR_KEY], 'collapsed')

    saveSidebar(false, page)
    assert.equal(page.attributes['data-sidebar'], 'expanded')
    assert.equal(page.items[SIDEBAR_KEY], 'expanded')
  })

  test('still applies to the page when storage is blocked', () => {
    const page = browser({ blocked: true })
    saveSidebar(true, page)
    assert.equal(page.attributes['data-sidebar'], 'collapsed')
  })
})

describe('the sidebar', () => {
  const sidebar = read('components/app/Sidebar.vue')
  const template = sidebar.slice(0, sidebar.indexOf('<script>'))
  const styles = sidebar.slice(sidebar.indexOf('<style'))
  const toggle = /<button\b[^>]*\bclass="[^"]*\bsidebar-toggle\b[^>]*>/.exec(template)?.[0] ?? ''

  test('has one button that says what it will do', () => {
    assert.equal(template.match(/\bsidebar-toggle\b/g)?.length, 1)
    assert.match(toggle, /type="button"/)
    assert.match(toggle, /:aria-expanded="expanded"/)
    assert.match(toggle, /:aria-label="toggleLabel"/)
    assert.match(toggle, /:title="toggleLabel"/)
    assert.match(sidebar, /'Expand navigation'/)
    assert.match(sidebar, /'Collapse navigation'/)
  })

  test('the button states no mode until the component has read it', () => {
    // The server sends the sidebar expanded to every reader, and the styles
    // may already draw it collapsed. Until the component mounts and reads the
    // mode, the button does not say expanded, and its name fits both modes.
    assert.match(sidebar, /\bread: false,/)
    assert.match(
      sidebar,
      /expanded: \(\{ read, collapsed \}\) => \(read \? String\(!collapsed\) : null\)/
    )
    assert.match(sidebar, /if \(!read\) return 'Collapse or expand navigation'/)
    const mounted = sidebar.slice(sidebar.indexOf('mounted()'))
    assert.match(
      mounted,
      /this\.collapsed = readSidebar\(document\.documentElement\)\s+this\.read = true/
    )
  })

  test('the button names the element it controls', () => {
    const id = /aria-controls="([^"]+)"/.exec(toggle)?.[1]
    assert.ok(id, 'the button has aria-controls')
    assert.ok(template.includes(` id="${id}"`), `an element has the id ${id}`)
  })

  test('the button is on documentation pages only, from 1024px', () => {
    assert.match(toggle, /v-if="docs"/)
    assert.match(toggle, /\bhidden lg:flex\b/)
  })

  test('renders expanded on the server and reads the mode once mounted', () => {
    assert.match(sidebar, /collapsed: false/)
    assert.match(sidebar, /mounted\(\) \{[^}]*readSidebar\(document\.documentElement\)/)
  })

  // Every rule for the strip sits inside the one media query, so the drawer
  // below 1024px keeps its full form whatever is stored.
  test('every style for the strip applies from 1024px only', () => {
    const outside = styles.replace(/@media \(min-width: 1024px\) \{[\s\S]*?\n\}\n/g, '')
    assert.ok(styles.includes("html[data-sidebar='collapsed'] .sidebar-docs"), 'has strip styles')
    assert.doesNotMatch(outside, /data-sidebar/)
  })

  test('the button keeps the choice', () => {
    assert.match(sidebar, /saveSidebar\(this\.collapsed, window\)/)
  })

  // vue-meta runs the inline script again on a navigation, and a page default
  // would change the mode too: the button's state comes from the attribute.
  test('the button follows the mode, whatever sets it', () => {
    assert.match(sidebar, /new MutationObserver\(/)
    assert.match(sidebar, /attributeFilter: \['data-sidebar'\]/)
    assert.match(sidebar, /beforeDestroy\(\) \{[^}]*\.disconnect\(\)/)
    assert.match(sidebar, /this\.collapsed = !readSidebar\(document\.documentElement\)/)
  })

  test('the strip is 3.5rem wide', () => {
    assert.match(styles, /html\[data-sidebar='collapsed'\] \.sidebar-docs \{\s*width: 3\.5rem;/)
  })

  test('the width slides only for a reader who has not asked for less motion', () => {
    const motion =
      /@media \(min-width: 1024px\) and \(prefers-reduced-motion: no-preference\) \{([\s\S]*?)\n\}\n/.exec(
        styles
      )?.[1] ?? ''
    assert.match(motion, /transition: width /)
    const rest = styles.replace(motion, '')
    assert.doesNotMatch(rest, /transition/)
  })

  test('what the strip leaves out is not rendered, so it takes no Tab stop', () => {
    for (const name of ['sidebar-recent', 'sidebar-footer', 'menu-title', 'menu .menu', 'kbd']) {
      const rule = new RegExp(
        `html\\[data-sidebar='collapsed'\\] \\.sidebar-docs \\.${name.replace('.', '\\.')}[,\\s][^}]*display: none;`
      )
      assert.match(styles, rule, name)
    }
  })

  test('the layout leaves the sidebar column to the sidebar', () => {
    const layout = read('layouts/default.vue')
    assert.match(layout, /grid-template-columns: auto minmax\(0, 1fr\);/)
    assert.match(layout, /grid-template-columns: auto minmax\(0, 1fr\) 15rem;/)
    assert.doesNotMatch(layout, /17rem minmax/)
  })
})

describe('the menu', () => {
  const menu = read('components/app/Menu.vue')

  test("keeps an item's text in the page when the strip shows its icon", () => {
    assert.match(menu, /<span class="menu-label">\{\{ item\.text \}\}<\/span>/)
  })

  test('gives an item a tooltip in the strip', () => {
    assert.match(menu, /:title="sidebar\.collapsed \? item\.text : null"/)
  })

  test('draws an icon in the strip for an item with none of its own', () => {
    assert.match(menu, /v-else-if="icons"[\s\S]*?class="menu-icon-fallback hidden /)
  })
})

// Storybook runs the inline script as well, so the story asks for the strip
// the way a page would: as the default, which a stored choice overrides.
test('Storybook has a story for the collapsed sidebar', () => {
  const stories = read('components/app/Sidebar.stories.js')
  assert.match(stories, /export const Collapsed = /)
  assert.match(stories, /setAttribute\('data-sidebar-default', 'collapsed'\)/)
  assert.match(stories, /removeAttribute\('data-sidebar-default'\)/)
})

// The sidebar is as tall as the window under the header, and stays there
// while the page scrolls. At the end of a page the footer comes up under its
// column. The sidebar gets shorter by as much, where before the footer pushed
// its top out of the window.
describe('the sidebar stays in the window at the end of a page', () => {
  const sidebar = read('components/app/Sidebar.vue')

  test('the clip is how far the footer has come up into the window', () => {
    // The column's bottom edge, from the top of the window, and the window's height.
    assert.equal(sidebarClip(800, 800), 0)
    assert.equal(sidebarClip(509, 800), 291)
    // A part of a pixel counts as a whole one, so the sidebar never overhangs.
    assert.equal(sidebarClip(508.4, 800), 292)
  })

  test('there is none while the column runs past the bottom of the window', () => {
    assert.equal(sidebarClip(2144, 800), 0)
    assert.equal(sidebarClip(800.5, 800), 0)
  })

  test('the sidebar is shorter by the clip, and its column keeps the height it had', () => {
    assert.match(sidebar, /\.sidebar-docs \{[^}]*min-height: calc\(100vh - 4rem\);/)
    assert.match(
      sidebar,
      /\.sidebar-docs > aside \{[^}]*height: calc\(100vh - 4rem - var\(--sidebar-clip, 0px\)\);/
    )
    // The utility class set a height the clip could not change.
    assert.doesNotMatch(sidebar, /lg:h-\[calc\(100vh-4rem\)\]/)
  })

  test("the component measures the clip on a scroll, a resize and a change in the page's height", () => {
    assert.match(
      sidebar,
      /sidebarClip\(this\.\$el\.getBoundingClientRect\(\)\.bottom, window\.innerHeight\)/
    )
    assert.match(sidebar, /style\.setProperty\('--sidebar-clip', /)
    assert.match(sidebar, /addEventListener\('scroll', this\.fitSoon, \{ passive: true \}\)/)
    assert.match(sidebar, /addEventListener\('resize', this\.fitSoon\)/)
    assert.match(sidebar, /new ResizeObserver\(this\.fitSoon\)/)
  })

  test('only beside the content, and it stops when the sidebar goes', () => {
    assert.match(sidebar, /if \(this\.docs\) \{\s*this\.fit\(\)/)
    assert.match(sidebar, /removeEventListener\('scroll', this\.fitSoon\)/)
    assert.match(sidebar, /removeEventListener\('resize', this\.fitSoon\)/)
    assert.match(sidebar, /this\.sizeObserver\.disconnect\(\)/)
    assert.match(sidebar, /cancelAnimationFrame\(this\.fitFrame\)/)
  })

  test('the strip has no scrollbar to take a quarter of its width', () => {
    assert.match(
      sidebar,
      /html\[data-sidebar='collapsed'\] \.sidebar-docs > aside \{[^}]*scrollbar-width: none;/
    )
  })
})
