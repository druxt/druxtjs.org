<template>
  <div :data-druxt-entity="(entity || {}).id || false" :data-druxt-type="(entity || {}).type" class="issue-list" data-testid="issue-list">
    <!-- A plain GET form, so a search works before the page hydrates and
         without JavaScript. Once it has, typing searches as it goes. -->
    <form method="get" :action="$route.path" class="issue-tools" role="search" @submit.prevent="search(true)">
      <label class="issue-search">
        <span class="sr-only">Search troubleshooting</span>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5" />
        </svg>
        <input
          v-model="query"
          :name="searchKey"
          type="search"
          placeholder="Search, or paste an error message"
          data-testid="issue-search"
          @input="search(false)"
        />
      </label>
      <input v-if="area" type="hidden" :name="areaKey" :value="area" />
    </form>
    <DruxtView :view-id="view.viewId" :display-id="view.displayId" />
  </div>
</template>

<script>
import { AREA_KEY, ISSUES_VIEW, SEARCH_KEY, areaFromQuery, queryWithSearch, searchFromQuery } from '~/utils/issues'

/** How long typing has to pause before the list follows it. */
const DEBOUNCE = 250

/**
 * The Issues list block: every troubleshooting issue, by area, with a
 * search, where the editor put it in the page.
 *
 * The docs_issues view gives the issues, filtered by the words of the
 * search. The search is the view's exposed filter, which DruxtView keeps in
 * the URL as `filter[q]` and follows when the URL changes, so this block
 * only writes the URL. The area is in the URL through the view's wrapper.
 * Either way a filtered list can be shared.
 */
export default {
  inheritAttrs: false,
  props: {
    entity: { type: Object, default: undefined },
  },
  data() {
    return { query: searchFromQuery(this.$route.query) }
  },
  computed: {
    areaKey: () => AREA_KEY,
    searchKey: () => SEARCH_KEY,
    view: () => ISSUES_VIEW,
    area: ({ $route }) => areaFromQuery($route.query),
  },
  watch: {
    // Back and forward change the search; the box follows them.
    '$route.query'(query) {
      const q = searchFromQuery(query)
      if (q !== this.query.trim()) this.query = q
    },
  },
  beforeDestroy() {
    clearTimeout(this.timer)
  },
  methods: {
    /**
     * Puts the search in the URL, which the view follows: at once for a
     * submit, after a pause in typing otherwise. It replaces the history
     * entry, as the view does for a filter it writes itself.
     */
    search(now) {
      clearTimeout(this.timer)
      const run = () => {
        const query = queryWithSearch(this.$route.query, this.query)
        if (searchFromQuery(query) === searchFromQuery(this.$route.query)) return
        this.$router.replace({ path: this.$route.path, query, hash: this.$route.hash }).catch(() => {})
      }
      if (now) run()
      else this.timer = setTimeout(run, DEBOUNCE)
    },
  },
}
</script>
