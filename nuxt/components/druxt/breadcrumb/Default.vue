<template>
  <!--
    DruxtBreadcrumb's crumbs, as the sticky bar under the site header. Crumbs with siblings open
    them through AppDropdown, and the trail ends in a crumb for the heading
    currently in view. On short viewports the bar hides on downward scroll,
    except where the module tab bar stacks beneath it. Anywhere but the
    layout, such as a Try it card, it is a plain trail in the flow.
  -->
  <div
    v-if="trail.length > 1"
    :class="pageBar ? [BAR, hidden ? 'translate-y-[-200%]' : ''] : ''"
  >
    <nav
      class="flex items-center gap-1 text-sm"
      :class="pageBar ? 'px-5 sm:px-8 lg:px-12 h-11' : 'flex-wrap'"
      aria-label="Breadcrumb"
    >
      <!-- Ancestors collapse into one menu below sm. -->
      <AppDropdown
        v-if="pageBar && ancestorItems.length"
        class="sm:hidden"
        :items="ancestorItems"
        button-class="px-1.5 py-1 text-base-content/70 hover:bg-base-200"
      >
        <span aria-hidden="true">…</span>
        <span class="sr-only">Parent pages</span>
      </AppDropdown>

      <ol class="items-center gap-1 min-w-0" :class="pageBar ? 'hidden sm:flex' : 'flex flex-wrap'">
        <li v-for="(crumb, index) of ancestors" :key="crumb.key" class="flex items-center gap-1">
          <span v-if="index" class="text-base-content/40" aria-hidden="true">/</span>
          <AppDropdown
            v-if="crumb.items"
            :items="crumb.items"
            :button-class="crumb.current
              ? 'px-1.5 py-1 font-semibold hover:bg-base-200'
              : 'px-1.5 py-1 text-base-content/70 hover:bg-base-200 hover:text-base-content'"
          >
            <span class="truncate max-w-xs" :aria-current="crumb.current ? 'page' : null">{{ crumb.label }}</span>
          </AppDropdown>
          <NuxtLink
            v-else-if="crumb.to"
            class="px-1.5 py-1 rounded-btn text-base-content/70 hover:bg-base-200 hover:text-base-content"
            :to="crumb.to"
            v-text="crumb.label"
          />
          <span
            v-else
            class="px-1.5 py-1 truncate max-w-xs"
            :class="crumb.current ? 'text-base-content' : 'text-base-content/70'"
            :aria-current="crumb.current ? 'page' : null"
            v-text="crumb.label"
          />
        </li>
      </ol>

      <span class="text-base-content/40" aria-hidden="true">/</span>
      <AppDropdown
        v-if="leaf.items"
        :items="leaf.items"
        button-class="px-1.5 py-1 font-semibold hover:bg-base-200"
      >
        <span class="truncate max-w-[11rem] sm:max-w-xs" :aria-current="leaf.current ? 'page' : null">{{ leaf.label }}</span>
      </AppDropdown>
      <span
        v-else
        class="px-1.5 py-1 font-semibold"
        :class="pageBar ? 'truncate max-w-[11rem] sm:max-w-xs' : ''"
        :aria-current="leaf.current ? 'page' : null"
        v-text="leaf.label"
      />
    </nav>
  </div>
</template>

<script>
const SHORT_VIEWPORT = 800

/** The page's own bar: under the header, over the page's padding. */
const BAR = `sticky top-16 z-40 -mx-5 sm:-mx-8 lg:-mx-12 -mt-8 lg:-mt-12 mb-8
  border-b border-base-300 bg-base-100/95 backdrop-blur transition-transform`

/** Scroll offset that counts a heading as reached: the sticky stack plus a line. */
const HEADING_OFFSET = 176

/** The Drupal menu the documentation's sections and their pages are in. */
const DOCS_MENU = 'docs'

const trim = (path) => String(path || '').replace(/\/$/, '')

/**
 * The breadcrumb, as DruxtBreadcrumb's wrapper.
 *
 * DruxtBreadcrumb resolves a Drupal page's trail from its path, each
 * ancestor through DruxtRouter. This wrapper draws it, and adds what the
 * trail does not carry: the sections a section crumb opens, the section's
 * other pages from Drupal's docs menu, and a last crumb for the heading in
 * view. A generated page's trail arrives the same way, as the component's
 * value, with the menus only it knows.
 *
 * All of that is for the page's own bar, which the layout asks for by
 * providing `pageBar`. Without it, the crumbs are drawn and nothing else.
 */
export default {
  inject: { pageBar: { default: false } },

  props: {
    /** DruxtBreadcrumb's crumbs: `{ text, to?, key?, items? }`, the page's own last. */
    crumbs: { type: Array, default: () => [] },
  },

  data: () => ({ hidden: false, lastY: 0, activeHeading: null, mounted: false }),

  computed: {
    BAR: () => BAR,
    path: ({ $route }) => trim($route.path) || '/',
    parts: ({ $route }) => $route.path.split('/').filter(Boolean),

    /** The documentation sections, for the section crumb's menu. */
    sectionItems() {
      return this.$store.state.menu
        .map((item) => ({ text: item.text, to: (item.props || {}).to || '' }))
        .filter((item) => item.to.length > 1)
    },

    /** The docs menu's links, as DruxtMenu stored them. */
    docsLinks() {
      const stored = (this.$store.state.druxtMenu || {}).entities || {}
      return Object.values(stored)
        .flatMap((entities) => Object.values(entities || {}))
        .filter((entity) => (entity.attributes || {}).menu_name === DOCS_MENU)
    },

    /** The other pages of the section the route is in; the section's own page is not one. */
    sectionDocItems() {
      const sectionTo = `/${this.parts[0] || ''}`
      const section = this.docsLinks.find(({ attributes }) => !attributes.parent && trim(attributes.url) === sectionTo)
      if (!section) return []
      return this.docsLinks
        .filter(({ attributes }) => attributes.parent === section.id && trim(attributes.url) !== sectionTo)
        .sort((a, b) => a.attributes.weight - b.attributes.weight)
        .map(({ attributes }) => ({ text: attributes.title, to: attributes.url }))
    },

    /** Module and API package routes stack the module tab bar beneath this bar. */
    pinned() {
      const [first, second, third] = this.parts
      if (first === 'modules' && second) return true
      return first === 'api' && second === 'packages' && !!third
    },

    /**
     * The trail drawn. Every entry: { key, label, to?, items?, current? }.
     * A crumb without a menu of its own gets the sections at the section's
     * level and the section's pages at the level below it. A document with
     * headings ends the trail with the heading in view.
     */
    trail() {
      const isSection = (to) => this.sectionItems.some((item) => trim(item.to) === trim(to))
      const trail = (this.crumbs || []).map((crumb, index, all) => {
        const to = crumb.to || undefined
        const at = to || (index === all.length - 1 ? this.path : '')
        let items = this.pageBar ? crumb.items : []
        if (items === undefined && index === 1 && isSection(at)) items = this.sectionItems
        if (items === undefined && index === 2 && this.sectionDocItems.length) items = this.sectionDocItems
        return {
          key: crumb.key || `${index}:${at}`,
          // An editor marks code in a title with backticks.
          label: String(crumb.text || '').replace(/`/g, ''),
          to,
          items: items && items.length ? items : undefined,
        }
      })
      // A trail that ends in a link has no crumb for the page itself: Drupal
      // resolved its ancestors and not the page, as on a 404. No bar then.
      if (!trail.length || trail[trail.length - 1].to) return []
      trail[trail.length - 1].current = true
      if (!this.pageBar || !this.headingItems.length) return trail
      return trail.concat([{ key: 'headings', label: this.activeHeading || 'On this page', items: this.headingItems }])
    },

    ancestors: ({ trail }) => trail.slice(0, -1),
    leaf: ({ trail }) => trail[trail.length - 1] || { label: '' },

    ancestorItems() {
      return this.ancestors
        .filter((crumb) => crumb.to || crumb.current)
        .map((crumb) => ({ text: crumb.label, to: crumb.to || this.$route.path }))
    },

    /**
     * The page's headings, once the page is in the browser. The bar renders
     * before the page does, and the heading crumb follows the reader's
     * scroll, so the server leaves it out.
     */
    headings() {
      if (!this.mounted) return []
      return (this.$store.state.toc || []).filter((o) => o.depth === 2 || o.depth === 3)
    },

    headingItems() {
      const base = this.headings.length ? Math.min(...this.headings.map((o) => o.depth)) : 2
      return this.headings.map((o) => ({ text: o.text, href: '#' + o.id, indent: o.depth > base }))
    },
  },

  watch: {
    $route() {
      this.hidden = false
      this.activeHeading = null
    },
  },

  mounted() {
    this.mounted = true
    if (!this.pageBar) return
    this.onScroll = () => {
      this.spy()
      if (this.pinned || window.innerHeight >= SHORT_VIEWPORT) {
        this.hidden = false
        return
      }
      const y = window.scrollY
      if (y <= 120) this.hidden = false
      else if (Math.abs(y - this.lastY) > 8) this.hidden = y > this.lastY
      this.lastY = y
    }
    window.addEventListener('scroll', this.onScroll, { passive: true })
  },

  beforeDestroy() {
    if (this.onScroll) window.removeEventListener('scroll', this.onScroll)
  },

  methods: {
    /** Tracks which heading is in view, for the trail's tail crumb. */
    spy() {
      let active = null
      for (const heading of this.headings) {
        const el = document.getElementById(heading.id)
        if (el && el.getBoundingClientRect().top <= HEADING_OFFSET) active = heading.text
        else break
      }
      this.activeHeading = active
    },
  },
}
</script>
