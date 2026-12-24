<template>
  <!-- Framed by Canvas's editor, the page alone: an editor arranges the page
       and not the site around it. No minimum height, so the editor's frame
       can shrink to the page. -->
  <div v-if="bare" class="bg-base-100 text-base-content font-sans antialiased">
    <Nuxt />
  </div>

  <div v-else class="min-h-screen flex flex-col bg-base-100 text-base-content font-sans antialiased">
    <a
      href="#main"
      class="sr-only focus:not-sr-only focus:absolute focus:z-[60] focus:m-3 focus:px-4 focus:py-2 focus:rounded-btn focus:bg-primary focus:text-primary-content"
    >Skip to content</a>

    <AppHeader
      class="sticky top-0 z-50"
      title="DruxtJS"
      :version="badge"
      :version-title="versionTitle"
      :docs="isDocs"
      @open-search="searchOpen = true"
      @open-nav="sidebar = true"
    />

    <!-- Documentation pages: sidebar / content / on-this-page -->
    <div v-if="isDocs" class="docs-grid flex-grow w-full max-w-[110rem] mx-auto" :class="{ 'docs-grid-wide': wide }">
      <AppSidebar :open="sidebar" @close="sidebar = false" @open-search="searchOpen = true" />

      <main id="main" class="min-w-0 px-5 py-8 sm:px-8 lg:px-12 lg:py-12">
        <!-- A page Drupal holds: DruxtBreadcrumb resolves its trail. A generated
             page has no Drupal route, so its trail is handed over as the value. -->
        <DruxtBreadcrumb v-if="routed" :key="`drupal:${$route.path}`" />
        <DruxtBreadcrumb v-else :key="$route.path" :value="generatedCrumbs" />
        <!-- Module identity chrome, in the layout so it survives navigation
             between a module's pages. On other routes it renders only the
             slot. -->
        <AppModuleHeader>
          <div class="mx-auto" :class="wide ? '' : 'max-w-content'">
            <Nuxt />
          </div>
        </AppModuleHeader>
      </main>

      <!-- Wide pages have no headings to list, and take the column instead. -->
      <aside v-if="!wide" class="hidden xl:block py-12 pr-8">
        <AppToc class="sticky top-24" />
      </aside>
    </div>

    <!-- Full-bleed pages (home) opt out of the docs grid, but keep the drawer
         the header's hamburger opens. -->
    <template v-else>
      <AppSidebar :open="sidebar" :docs="false" @close="sidebar = false" @open-search="searchOpen = true" />
      <main id="main" class="flex-grow">
        <Nuxt />
      </main>
    </template>

    <!-- Outside both layouts above, so it renders on every route. -->
    <AppSiteFooter :version="badge" :version-title="versionTitle" />

    <AppSearch :open="searchOpen" @close="searchOpen = false" />

    <AppSignInDialog />

    <!-- Asks once per browser whether Google Analytics may run. -->
    <client-only>
      <AppConsentBanner />
    </client-only>

    <!-- For a signed-in editor: the revision pill and the diff drawn on the page. -->
    <AppEditorBar />
    <AppPageDiff />
  </div>
</template>

<script>
import { trapTab } from '~/utils/focus'
import { badgeOf, titleOf } from '~/lib/version-badge'
import { generatedCrumbs } from '~/utils/crumbs'
import { modulePkgs } from '~/components/app/icon/module'
import canvasLayout from '~/modules/canvas-headless/layout'
import { layoutAt, pageGrid } from '~/utils/page-layout'
import { applySidebar } from '~/utils/sidebar'

export default {
  data() {
    // DruxtRouter's catch-all page has this layout, so the layout asks what
    // a Canvas Headless page of its own asks: whether the editor frames it.
    const req = process.server ? this.$ssrContext.req : undefined
    return {
      bare: this.isBare(this.$route.query, req),
      sidebar: false,
      searchOpen: false,
      /** Element to return focus to when the drawer closes. */
      restoreFocusTo: null,
    }
  },

  // A landing page asks for the collapsed sidebar on the root element, in the
  // HTML the server sends: the inline script in nuxt.config.js reads it before
  // first paint, and a reader's stored choice wins over it.
  head() {
    return {
      htmlAttrs: this.sidebarDefault ? { 'data-sidebar-default': this.sidebarDefault } : {},
    }
  },

  computed: {
    /** The version badge: a development build names its tag, with the build time in the title. */
    badge: ({ $config }) => badgeOf($config.druxtVersion),
    versionTitle: ({ $config }) => titleOf($config.druxtVersion),
    /** Home, sign-in, the OAuth callback and a Canvas page are full-bleed; everything else is documentation. */
    isDocs: ({ $route }) =>
      $route.name !== 'canvas-headless-page' &&
      !['/', '/login', '/callback'].includes($route.path.replace(/(.)\/$/, '$1')),
    /** Whether DruxtRouter's catch-all route answers this path: a page Drupal holds. */
    routed: ({ $route }) => $route.name === 'druxt-router',
    /** A generated page's breadcrumb, titled by the recent-documents store the page records itself into. */
    generatedCrumbs({ $route, $store }) {
      const path = $route.path.replace(/(.)\/$/, '$1')
      const { text: title } = ($store.state.recent || []).find((o) => (o.to || '').replace(/(.)\/$/, '$1') === path) || {}
      return generatedCrumbs({ path, menu: $store.state.menu, modules: $store.state.modules || [], packages: modulePkgs, title })
    },
    /** The grid for the layout an editor chose for a Canvas page, which middleware/page-layout.js read. */
    grid: ({ $route, $store }) => pageGrid(layoutAt($store.state.pageLayouts, $route.path), $route.path),
    /** A wide page has no prose to cap and no headings to list. */
    wide: ({ grid }) => grid.wide,
    /** The sidebar's default on this page, for a reader with no stored choice: `collapsed`, or null. */
    sidebarDefault: ({ bare, isDocs, grid }) => (!bare && isDocs && grid.sidebar) || null,
  },

  methods: {
    /**
     * Whether the page stands alone, without the site around it.
     *
     * @param {object} query - The route's query.
     * @param {object} [req] - The request, on the server.
     * @returns {boolean} True where Canvas's editor frames the page, or the query asks for the page alone.
     */
    isBare(query, req) {
      return Boolean(this.$config.canvasHeadless) && canvasLayout({ query, req }) === 'canvas-headless'
    },
  },

  watch: {
    // Nuxt's own scroll-to-top does not fire when a navigation crosses the
    // isDocs boundary. Path-gated, so table of contents jumps still work.
    $route(to, from) {
      this.bare = this.isBare(to.query)
      this.sidebar = false
      this.searchOpen = false
      if (to.path !== from.path) {
        window.scrollTo({ top: 0, behavior: 'instant' })
      }
    },

    // A navigation between a landing page and any other changes the default.
    // The inline script ran for the page the reader arrived on, so the mode is
    // set again here: a reader with a stored choice keeps it.
    sidebarDefault(value) {
      applySidebar(value, window)
    },

    /**
     * Drawer focus handling: opening moves focus into the drawer, closing
     * returns it to whatever opened it.
     *
     * @param {boolean} open - Whether the drawer is now open.
     */
    sidebar(open) {
      if (open) {
        this.restoreFocusTo = document.activeElement
        this.$nextTick(() => {
          const close = document.querySelector('aside [aria-label="Close menu"]')
          if (close) close.focus()
        })
        return
      }
      const target = this.restoreFocusTo
      this.restoreFocusTo = null
      if (target && document.contains(target)) this.$nextTick(() => target.focus())
    },
  },

  mounted() {
    this.onKey = (e) => {
      const tag = (e.target.tagName || '').toLowerCase()
      const typing = tag === 'input' || tag === 'textarea' || e.target.isContentEditable
      const cmdK = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k'
      if (cmdK || (e.key === '/' && !typing)) {
        e.preventDefault()
        this.searchOpen = true
      }
      // The drawer is a modal overlay; Escape is the keyboard way out.
      if (e.key === 'Escape' && this.sidebar) this.sidebar = false

      // Keep Tab inside the drawer while it is open.
      if (this.sidebar) trapTab(document.querySelector('aside'), e)
    }
    window.addEventListener('keydown', this.onKey)
  },

  beforeDestroy() {
    window.removeEventListener('keydown', this.onKey)
  },
}
</script>

<style scoped>
/* Plain CSS, because this Tailwind version does not convert the
   underscore-as-space in a multi-token arbitrary value such as
   grid-cols-[auto_minmax(0,1fr)].

   The sidebar's column is `auto`: components/app/Sidebar.vue sets its own
   width, 17rem or the 3.5rem strip, and the content column takes the rest. */
@media (min-width: 1024px) {
  .docs-grid {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
  }
}

@media (min-width: 1280px) {
  .docs-grid {
    grid-template-columns: auto minmax(0, 1fr) 15rem;
  }

  .docs-grid-wide {
    grid-template-columns: auto minmax(0, 1fr);
  }
}
</style>
