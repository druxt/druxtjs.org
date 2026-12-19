<template>
  <!-- Beside every page read in a workspace, so an editor goes through the
       changes one page at a time without losing their place in the list. -->
  <transition name="wrp-slide">
    <aside
      v-if="open"
      class="wrp"
      role="complementary"
      :aria-label="`Review of ${label}`"
      data-testid="review-panel"
      @keydown.esc="close"
    >
      <header class="wrp-head">
        <div class="wrp-titles">
          <p class="wrp-kicker">Reviewing</p>
          <h2 class="wrp-title" :title="label">{{ label }}</h2>
        </div>
        <button
          type="button"
          class="wrp-icon"
          :disabled="loading"
          aria-label="Check for new changes"
          title="Check for new changes"
          data-testid="review-panel-refresh"
          @click="load"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 12a8 8 0 1 1-2.34-5.66M20 4v5h-5" /></svg>
        </button>
        <button
          ref="close"
          type="button"
          class="wrp-icon"
          aria-label="Close the review panel"
          title="Close"
          data-testid="review-panel-close"
          @click="close"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </button>
      </header>

      <div v-if="pages.length" class="wrp-progress" data-testid="review-panel-progress" aria-live="polite">
        <span>{{ progress.reviewed }} of {{ progress.total }} reviewed</span>
        <span class="wrp-bar" aria-hidden="true"><span :style="{ width: `${percent}%` }" /></span>
        <label class="wrp-diff">
          <input
            type="checkbox"
            role="switch"
            class="toggle toggle-sm toggle-primary"
            :checked="diff"
            :aria-checked="String(diff)"
            data-testid="review-panel-diff"
            @change="setDiff($event.target.checked)"
          />
          <span>Show changes against live</span>
        </label>
      </div>

      <div class="wrp-body">
        <p v-if="loading && !pages.length" class="wrp-note">Loading changes…</p>
        <div v-else-if="failure" class="wrp-note" role="alert">
          <p>{{ failure }}</p>
          <button type="button" class="wrp-link" @click="load">Try again</button>
        </div>
        <p v-else-if="loaded && !pages.length" class="wrp-note">Nothing in {{ label }} differs from live.</p>

        <section v-for="group of groups" :key="group.section" class="wrp-group">
          <h3 class="wrp-group-h">{{ group.label }}</h3>
          <ul class="wrp-list">
            <li
              v-for="page of group.pages"
              :key="page.id"
              class="wrp-row"
              :class="[`is-${stateOf(page)}`, { current: isCurrent(page) }]"
              :data-testid="`review-panel-row-${page.id}`"
              :data-state="stateOf(page)"
            >
              <input
                :id="`wrp-${page.id}`"
                type="checkbox"
                class="wrp-check"
                :checked="stateOf(page) === 'reviewed'"
                :aria-label="`Reviewed: ${page.title}`"
                @change="toggle(page, $event.target.checked)"
              />
              <span class="wrp-text">
                <NuxtLink
                  v-if="page.href"
                  :to="linkTo(page.href, diff)"
                  class="wrp-page"
                  :aria-current="isCurrent(page) ? 'page' : null"
                >{{ page.title }}</NuxtLink>
                <span v-else class="wrp-page">{{ page.title }}</span>
                <span class="wrp-meta">
                  <span :class="`wrp-status ${page.status}`">{{ page.status === 'new' ? 'New' : 'Changed' }}</span>
                  <span v-if="stateOf(page) === 'changed'" class="wrp-again">Edited again since you reviewed it</span>
                </span>
              </span>
            </li>
          </ul>
        </section>
      </div>

      <footer class="wrp-foot">
        <NuxtLink to="/workspace" class="wrp-link">Open the full review</NuxtLink>
      </footer>
    </aside>
  </transition>
</template>

<script>
import { loadChanges, panelOf } from '~/lib/workspace-review'
import { progressOf, readTicks, stateOf, tick, untick, writeTicks } from '~/lib/review-ticks'
import { linkTo, queryWith, readDiff, writeDiff } from '~/lib/review-diff'

/** Where the browser keeps whether the panel was out, so a reload keeps it out. */
const OPEN_KEY = 'druxt-review-panel'

/** One spelling of a path, so the route and a row's alias compare equal. */
const normalise = (path) => {
  const trimmed = decodeURI(String(path || '').split('?')[0].split('#')[0])
  return trimmed.length > 1 ? trimmed.replace(/\/+$/, '') : trimmed
}

/**
 * The review panel: the pages a workspace changes, by section and title, each
 * with a tick for "reviewed". It slides out beside the page and stays out as
 * the editor moves from page to page, so the list is where they left it.
 *
 * The order never depends on when a page was saved, so an edit made while
 * reviewing does not move a row. A tick holds the revision it was given
 * against, and a page edited again afterwards loses its tick and says so.
 * Ticks are kept in this browser, per workspace.
 *
 * The diff switch opens every page in the list with its changes against
 * live showing, and keeps them showing as the editor moves down the list.
 */
export default {
  name: 'AppWorkspaceReviewPanel',

  data: () => ({
    pages: [],
    ticks: {},
    label: '',
    loading: false,
    loaded: false,
    failure: '',
    diff: false,
  }),

  computed: {
    signedIn: ({ $auth }) => Boolean($auth && $auth.loggedIn),
    workspace: ({ $store }) => $store.state.editor.workspace,
    open: ({ $store, signedIn, workspace }) => Boolean($store.state.editor.reviewPanel && signedIn && workspace),
    groups: ({ pages }) => panelOf(pages),
    progress: ({ ticks, pages }) => progressOf(ticks, pages),
    percent: ({ progress }) => (progress.total ? Math.round((100 * progress.reviewed) / progress.total) : 0),
  },

  watch: {
    open: {
      handler(on) {
        this.remember(on)
        if (on) this.load()
      },
    },
    // Arriving at a page in the list, by the panel or any other link, shows
    // it the way the switch says. Only on a new page: a diff turned off on
    // this one from the editor bar stays off.
    '$route.path'() {
      this.applyDiff()
    },
    pages() {
      this.applyDiff()
    },
    workspace() {
      this.pages = []
      this.loaded = false
      this.ticks = this.workspace ? readTicks(this.storage(), this.workspace) : {}
      if (this.open) this.load()
    },
  },

  mounted() {
    if (this.workspace) this.ticks = readTicks(this.storage(), this.workspace)
    this.diff = readDiff(this.storage())
    let wasOpen = false
    try {
      wasOpen = window.localStorage.getItem(OPEN_KEY) === '1'
    } catch (error) {}
    if (wasOpen) this.$store.commit('setReviewPanel', true)
    if (this.open) this.load()
    // Back from Drupal's tab, the editor may have saved a page: look again.
    this.onVisible = () => {
      if (this.open && document.visibilityState === 'visible') this.load()
    }
    document.addEventListener('visibilitychange', this.onVisible)
  },

  beforeDestroy() {
    document.removeEventListener('visibilitychange', this.onVisible)
    document.documentElement.classList.remove('review-panel-open')
  },

  methods: {
    stateOf(page) {
      return stateOf(this.ticks, page)
    },

    isCurrent(page) {
      return Boolean(page.href) && normalise(page.href) === normalise(this.$route.path)
    },

    storage() {
      try {
        return window.localStorage
      } catch (error) {
        return undefined
      }
    },

    toggle(page, checked) {
      this.ticks = checked ? tick(this.ticks, page) : untick(this.ticks, page)
      writeTicks(this.storage(), this.workspace, this.ticks)
    },

    close() {
      this.$store.commit('setReviewPanel', false)
    },

    linkTo,

    setDiff(on) {
      this.diff = Boolean(on)
      writeDiff(this.storage(), this.diff)
      this.applyDiff()
    },

    /**
     * Brings the page on screen into line with the switch, when it is one of
     * the workspace's pages. The URL is the diff's record, so it changes in
     * place, with no new history entry.
     */
    applyDiff() {
      if (!this.open || !this.pages.some((page) => this.isCurrent(page))) return
      const query = queryWith(this.$route.query, this.diff)
      if (!query) return
      this.$router.replace({ path: this.$route.path, query, hash: this.$route.hash }).catch(() => {})
    },

    /** Keeps the panel out across reloads, and makes room for it on a wide screen. */
    remember(on) {
      try {
        if (on) window.localStorage.setItem(OPEN_KEY, '1')
        else window.localStorage.removeItem(OPEN_KEY)
      } catch (error) {}
      document.documentElement.classList.toggle('review-panel-open', on)
    },

    async load() {
      if (this.loading || !this.workspace) return
      this.loading = true
      this.failure = ''
      const workspace = this.workspace
      const get = (url, config) => this.$druxt.axios.get(url, config)
      try {
        const [pages, label] = await Promise.all([loadChanges(get, workspace), this.labelOf(get, workspace)])
        // A workspace switched while the answer was on its way is not this one.
        if (workspace !== this.workspace) return
        this.pages = pages
        this.label = label
        this.loaded = true
      } catch (error) {
        this.failure = error.failure || 'Drupal did not answer.'
      } finally {
        this.loading = false
      }
    },

    /** The workspace's label, or its id when Drupal will not say. */
    async labelOf(get, workspace) {
      try {
        const { data } = await get('/jsonapi/workspace/workspace', {
          params: { 'filter[drupal_internal__id]': workspace, 'fields[workspace--workspace]': 'label' },
        })
        return (((data && data.data) || [])[0] || { attributes: {} }).attributes.label || workspace
      } catch (error) {
        return workspace
      }
    },
  },
}
</script>

<style>
.wrp {
  --wrp-width: min(22rem, calc(100vw - 1rem));
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 54;
  display: flex;
  flex-direction: column;
  width: var(--wrp-width);
  background: hsl(var(--b1));
  color: hsl(var(--bc));
  border-left: 1px solid hsl(var(--b3));
  box-shadow: -16px 0 32px -16px rgb(15 23 32 / 0.25);
  font-size: 0.875rem;
}
/* Room for the panel where the header's wide layout, which starts at
   1280px, still fits beside it. On a narrower screen the panel lies over the
   on-this-page column instead, clear of the article. */
@media (min-width: 1680px) {
  html.review-panel-open body {
    padding-right: 22rem;
  }
}
/* Too narrow to move the editor bar aside, so the panel stops above it. */
@media (max-width: 1199px) {
  .wrp {
    bottom: calc(4.25rem + env(safe-area-inset-bottom, 0px));
    border-bottom: 1px solid hsl(var(--b3));
    border-bottom-left-radius: 0.75rem;
  }
}
@media (min-width: 1200px) {
  /* The editor bar centres on what is left of the screen, clear of the panel. */
  html.review-panel-open .editor-bar:not(.docked) {
    left: calc((100% - 22rem) / 2);
    max-width: calc(100vw - 22rem - 1.5rem);
  }
}
.wrp-slide-enter-active,
.wrp-slide-leave-active {
  transition: transform var(--motion-base, 200ms) var(--motion-ease-out, ease-out);
}
.wrp-slide-enter,
.wrp-slide-leave-to {
  transform: translateX(100%);
}
@media (prefers-reduced-motion: reduce) {
  .wrp-slide-enter-active,
  .wrp-slide-leave-active {
    transition: none;
  }
}
.wrp-head {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.875rem 0.75rem 0.5rem 1rem;
}
.wrp-titles {
  flex: 1;
  min-width: 0;
}
.wrp-kicker {
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: hsl(var(--bc) / 0.6);
}
.wrp-title {
  font-size: 1rem;
  font-weight: 700;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.wrp-icon {
  display: inline-grid;
  place-items: center;
  width: 2rem;
  height: 2rem;
  border-radius: 0.5rem;
  color: hsl(var(--bc) / 0.75);
}
.wrp-icon:hover,
.wrp-icon:focus-visible {
  background: hsl(var(--b2));
  color: hsl(var(--bc));
}
.wrp-icon:disabled {
  opacity: 0.5;
}
.wrp-icon svg {
  width: 1.1rem;
  height: 1.1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.wrp-progress {
  display: grid;
  gap: 0.375rem;
  padding: 0 1rem 0.75rem;
  border-bottom: 1px solid hsl(var(--b3));
  font-size: 0.8rem;
  color: hsl(var(--bc) / 0.75);
}
.wrp-bar {
  display: block;
  height: 4px;
  border-radius: 2px;
  background: hsl(var(--b3));
  overflow: hidden;
}
.wrp-bar span {
  display: block;
  height: 100%;
  background: hsl(var(--p));
  transition: width var(--motion-base, 200ms) var(--motion-ease-out, ease-out);
}
.wrp-diff {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.25rem;
  color: hsl(var(--bc));
  cursor: pointer;
}
.wrp-body {
  flex: 1;
  overflow-y: auto;
  padding: 0.5rem 0 1rem;
  overscroll-behavior: contain;
}
.wrp-note {
  padding: 0.75rem 1rem;
  color: hsl(var(--bc) / 0.7);
}
.wrp-group-h {
  padding: 0.75rem 1rem 0.25rem;
  font-size: 0.7rem;
  font-weight: 600;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  color: hsl(var(--bc) / 0.6);
}
.wrp-row {
  display: flex;
  align-items: flex-start;
  gap: 0.625rem;
  padding: 0.5rem 1rem;
  border-left: 3px solid transparent;
}
.wrp-row.current {
  background: hsl(var(--p) / 0.1);
  border-left-color: hsl(var(--p));
}
.wrp-check {
  flex: none;
  width: 1.05rem;
  height: 1.05rem;
  margin-top: 0.15rem;
  accent-color: hsl(var(--p));
  cursor: pointer;
}
.wrp-text {
  display: grid;
  gap: 0.2rem;
  min-width: 0;
}
.wrp-page {
  font-weight: 500;
  overflow-wrap: anywhere;
}
a.wrp-page:hover,
a.wrp-page:focus-visible {
  text-decoration: underline;
}
.wrp-row.is-reviewed .wrp-page {
  color: hsl(var(--bc) / 0.55);
}
.wrp-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.375rem;
  font-size: 0.72rem;
}
.wrp-status {
  padding: 0 0.375rem;
  border-radius: 999px;
  font-weight: 600;
}
.wrp-status.new {
  background: #e3f5ee;
  color: #0d6b4f;
}
.wrp-status.changed {
  background: #fff4e0;
  color: #8a5300;
}
.wrp-again {
  color: #8a5300;
  font-weight: 600;
}
.wrp-foot {
  padding: 0.75rem 1rem calc(0.75rem + env(safe-area-inset-bottom, 0px));
  border-top: 1px solid hsl(var(--b3));
}
.wrp-link {
  color: hsl(var(--p));
  font-weight: 600;
}
.wrp-link:hover {
  text-decoration: underline;
}
</style>
