<template>
  <div :class="{ 'sidebar-docs': docs }">
    <!-- Mobile backdrop, shown wherever the drawer is: documentation pages
         keep a sidebar from `lg`, full-bleed pages from `xl`. -->
    <div v-if="open" class="fixed inset-0 z-40 bg-neutral/60" :class="docs ? 'lg:hidden' : 'xl:hidden'" @click="$emit('close')" />

    <aside
      class="bg-base-100 border-r border-base-300 w-[17rem] flex-shrink-0 overflow-y-auto
             fixed inset-y-0 left-0 z-50 h-full transition-transform duration-200 ease-out"
      :class="[
        // `invisible` when closed, not only translated off-screen: a
        // transform alone would leave the drawer's links in the tab order.
        open ? 'translate-x-0' : '-translate-x-full invisible',
        // The height beside the content is set in the styles below.
        docs ? 'lg:sticky lg:top-16 lg:z-auto lg:translate-x-0 lg:visible' : '',
      ]"
      :aria-label="docs ? 'Documentation navigation' : 'Site navigation'"
    >
      <div class="flex items-center justify-between h-16 px-4 border-b border-base-300" :class="docs ? 'lg:hidden' : 'xl:hidden'">
        <span class="text-sm font-semibold">Menu</span>
        <button type="button" class="btn btn-ghost btn-square btn-sm" aria-label="Close menu" @click="$emit('close')">
          <span aria-hidden="true" class="text-xl leading-none">&times;</span>
        </button>
      </div>

      <div class="sidebar-body p-4 space-y-6">
        <div class="sidebar-tools flex items-center gap-1">
          <!-- From `lg`, on documentation pages: collapses the sidebar to a
               strip of icons, and expands it again. The styles below read the
               mode from the root element, so the strip is drawn before this
               component mounts. The negative margin puts the button where the
               strip has it, so it stays under the pointer. -->
          <button
            v-if="docs"
            type="button"
            class="sidebar-toggle hidden lg:flex -ml-1.5 flex-shrink-0 items-center justify-center w-9 h-9 rounded-btn text-base-content/70 hover:bg-base-200 hover:text-base-content transition-colors"
            :aria-expanded="expanded"
            aria-controls="sidebar-navigation"
            :aria-label="toggleLabel"
            :title="toggleLabel"
            @click="toggle"
          >
            <AppIconCollapse class="w-5 h-5" />
          </button>

          <button
            type="button"
            class="sidebar-search flex-1 min-w-0 flex items-center gap-2 h-9 px-3 rounded-btn border border-base-300 bg-base-200 text-sm text-base-content/70 hover:border-primary hover:text-base-content transition-colors"
            :title="collapsed ? 'Search docs' : null"
            @click="$emit('open-search')"
          >
            <AppIconSearch class="w-4 h-4 flex-shrink-0" />
            <span class="sidebar-search-label flex-1 min-w-0 text-left truncate">Search docs</span>
            <kbd class="kbd kbd-xs flex-shrink-0">{{ shortcut }}</kbd>
          </button>
        </div>

        <div id="sidebar-navigation" class="space-y-6">
          <!-- The docs menu is a Drupal block, placed in the sidebar region of the consumer's theme. -->
          <DruxtBlockRegion v-if="$config.decoupledTheme" name="sidebar" :theme="$config.decoupledTheme.default" />

          <ul v-if="recent.length" class="sidebar-recent menu gap-0.5">
            <li class="menu-title px-3 pb-1">
              <span class="text-xs font-semibold uppercase tracking-wider text-base-content/70">Recent documents</span>
            </li>
            <li v-for="(item, key) of recent" :key="key">
              <NuxtLink class="rounded-btn px-3 py-1.5 text-sm text-base-content/70 hover:text-base-content" :to="item.to">
                <component :is="iconFor(item)" class="inline-block w-4 h-4 mr-2 flex-shrink-0 stroke-current opacity-70" />
                <span class="min-w-0">
                  <span class="block truncate">{{ item.text }}</span>
                  <!-- Several documents share a title (every module has a
                       "Deprecations" page), so the title alone is ambiguous. -->
                  <span
                    v-if="contextFor(item.to)"
                    class="block text-[11px] text-base-content/70 truncate"
                  >{{ contextFor(item.to) }}</span>
                </span>
              </NuxtLink>
            </li>
          </ul>
        </div>
      </div>

      <div class="sidebar-footer p-4 mt-2 border-t border-base-300 text-xs text-base-content/70 flex items-center justify-between">
        <span>DruxtJS docs</span>
        <a class="link link-hover" href="https://github.com/druxt/druxt.js" target="_blank" rel="noopener">GitHub</a>
      </div>
    </aside>
  </div>
</template>

<script>
import { documentContext } from '~/utils/content'
import { MAC_SHORTCUT, searchShortcut } from '~/utils/platform'
import { readSidebar, saveSidebar, sidebarClip } from '~/utils/sidebar'

export default {
  // The menu inside is drawn by a Drupal block, several components down, and
  // gives each item a tooltip while the sidebar is a strip.
  provide() {
    const sidebar = {}
    Object.defineProperty(sidebar, 'collapsed', { enumerable: true, get: () => this.collapsed })
    return { sidebar }
  },

  props: {
    open: { type: Boolean, default: false },
    /** false on full-bleed pages: drawer only, never sticky beside content. */
    docs: { type: Boolean, default: true },
  },

  data: () => ({
    shortcut: MAC_SHORTCUT,
    // The server renders the sidebar expanded for every reader. The inline
    // script in nuxt.config.js has set the reader's mode on the root element
    // by the time this mounts.
    collapsed: false,
    // Whether this component has read that mode yet.
    read: false,
  }),

  computed: {
    /** The button is named for what it will do, once the mode is read. */
    toggleLabel({ read, collapsed }) {
      if (!read) return 'Collapse or expand navigation'
      return collapsed ? 'Expand navigation' : 'Collapse navigation'
    },

    /** The button's `aria-expanded`: none until the mode is read, since the styles may draw the strip before then. */
    expanded: ({ read, collapsed }) => (read ? String(!collapsed) : null),

    // Excludes the page you are on, which would always be the first entry.
    recent: ({ $store, $route }) => $store.state.recent
      .filter((o) => o.to !== $route.path)
      .slice(0, 5),
  },

  mounted() {
    this.shortcut = searchShortcut()
    this.collapsed = readSidebar(document.documentElement)
    this.read = true
    // The attribute is the mode, whatever sets it: vue-meta runs the inline
    // script again on a navigation, and a page may set a default of its own.
    this.modeObserver = new MutationObserver(() => {
      this.collapsed = readSidebar(document.documentElement)
    })
    this.modeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['data-sidebar'] })
    // Beside the content, the sidebar gives way to the footer at the end of
    // a page. The column is as tall as the content, so its height changes
    // when the page's does.
    if (this.docs) {
      this.fit()
      window.addEventListener('scroll', this.fitSoon, { passive: true })
      window.addEventListener('resize', this.fitSoon)
      if (window.ResizeObserver) {
        this.sizeObserver = new ResizeObserver(this.fitSoon)
        this.sizeObserver.observe(this.$el)
      }
    }
  },

  beforeDestroy() {
    if (this.modeObserver) this.modeObserver.disconnect()
    if (this.sizeObserver) this.sizeObserver.disconnect()
    window.removeEventListener('scroll', this.fitSoon)
    window.removeEventListener('resize', this.fitSoon)
    if (this.fitFrame) cancelAnimationFrame(this.fitFrame)
  },

  methods: {
    /** Make the sidebar shorter by as much as the footer has come up into the window. */
    fit() {
      const clip = sidebarClip(this.$el.getBoundingClientRect().bottom, window.innerHeight)
      if (clip === this.clip) return
      this.clip = clip
      this.$el.style.setProperty('--sidebar-clip', `${clip}px`)
    },

    /** The same, once for each frame however many events ask. */
    fitSoon() {
      if (this.fitFrame) return
      this.fitFrame = requestAnimationFrame(() => {
        this.fitFrame = null
        this.fit()
      })
    },

    /** Collapse or expand the sidebar, and keep the choice for the next page. */
    toggle() {
      this.collapsed = !readSidebar(document.documentElement)
      saveSidebar(this.collapsed, window)
    },

    // Where a recent document sits, so same-titled pages are told apart.
    contextFor(to) {
      return documentContext(to)
    },

    iconFor(item) {
      return 'app-icon-' + item.to.slice(1).split('/')[0]
    },
  },
}
</script>

<style>
/* Not scoped: the strip restyles the menu, which another component draws.

   From 1024px a documentation page keeps the sidebar beside the content. Its
   grid column in layouts/default.vue is `auto`, so the width set here is the
   column's width. Below 1024px the sidebar is the drawer, in its full form,
   and none of this applies. */
@media (min-width: 1024px) {
  /* The column is at least as tall as the window under the header, whatever
     height the sidebar inside it has. */
  .sidebar-docs {
    width: 17rem;
    min-height: calc(100vh - 4rem);
  }

  /* As tall as the window under the header, less what the footer covers at
     the end of a page: the component sets `--sidebar-clip`. The top stays
     under the header, and what does not fit scrolls inside. */
  .sidebar-docs > aside {
    width: 100%;
    height: calc(100vh - 4rem - var(--sidebar-clip, 0px));
    overflow-x: hidden;
  }

  /* A fixed width, so nothing inside wraps while the column slides. */
  .sidebar-docs .sidebar-body,
  .sidebar-docs .sidebar-footer {
    width: 17rem;
  }

  /* Collapsed: a strip of icons. `data-sidebar` is on the root element before
     first paint, set by the inline script in nuxt.config.js. */
  html[data-sidebar='collapsed'] .sidebar-docs {
    width: 3.5rem;
  }

  /* A scrollbar would take a quarter of the strip. It still scrolls. */
  html[data-sidebar='collapsed'] .sidebar-docs > aside {
    scrollbar-width: none;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-body {
    width: 3.5rem;
    padding: 1rem 0.625rem;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-body > * + *,
  html[data-sidebar='collapsed'] .sidebar-docs #sidebar-navigation > * + * {
    margin-top: 0.5rem;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-tools {
    flex-direction: column;
    gap: 0.25rem;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-toggle {
    margin: 0;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-toggle svg {
    transform: rotate(180deg);
  }

  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-search {
    flex: none;
    width: 2.25rem;
    padding: 0;
    justify-content: center;
  }

  /* daisyUI's menu clips what leaves its box, and with no padding that
     would be the focus ring. */
  html[data-sidebar='collapsed'] .sidebar-docs .menu {
    padding: 0;
    gap: 0.25rem;
    overflow: visible;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .menu > li > a {
    position: relative;
    width: 2.25rem;
    height: 2.25rem;
    padding: 0;
    gap: 0;
    justify-content: center;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .menu > li > a > svg {
    margin: 0;
  }

  /* The current section. With no text beside it, the icon takes the colour
     the menu gives the current item, which daisyUI's menu rule resets. */
  html[data-sidebar='collapsed'] .sidebar-docs .menu > li > a.text-primary-focus {
    color: hsl(var(--pf));
  }

  html[data-sidebar='collapsed'] .sidebar-docs .menu > li > a.text-primary-focus > svg {
    opacity: 1;
  }

  html[data-sidebar='collapsed'] .sidebar-docs .menu-icon-fallback {
    display: inline-block;
  }

  /* The text stays in the page as the accessible name of its icon. */
  html[data-sidebar='collapsed'] .sidebar-docs .menu-label,
  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-search-label {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: -1px;
    padding: 0;
    overflow: hidden;
    clip: rect(0, 0, 0, 0);
    white-space: nowrap;
    border-width: 0;
  }

  /* Not rendered, so none of it takes a Tab stop: a section's document tree,
     the headings, the shortcut, recent documents and the footer. */
  html[data-sidebar='collapsed'] .sidebar-docs .menu .menu,
  html[data-sidebar='collapsed'] .sidebar-docs .menu-title,
  html[data-sidebar='collapsed'] .sidebar-docs .kbd,
  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-recent,
  html[data-sidebar='collapsed'] .sidebar-docs .sidebar-footer {
    display: none;
  }
}

/* The column slides between the two widths, for a reader who has not asked
   for less motion. */
@media (min-width: 1024px) and (prefers-reduced-motion: no-preference) {
  .sidebar-docs {
    transition: width var(--motion-base, 200ms) var(--motion-ease-out, ease-out);
  }
}
</style>
