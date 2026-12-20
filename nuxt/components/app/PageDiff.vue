<template>
  <div v-if="active">
    <!-- Where the changes are on a long page, from @druxt-contrib/diff. -->
    <DiffMinimap
      v-if="(editor.diff || {}).blocks"
      :blocks="editor.diff.blocks"
      side="right"
      label="Changes against the live page"
      :name="markName"
    />

    <!-- Where whole blocks were removed, a marker in the margin opens to what was there. -->
    <div v-if="removed.length" class="page-diff-removed" aria-live="polite">
      <div
        v-for="marker of removed"
        :key="marker.key"
        class="absolute z-30"
        :style="{ top: marker.top + 'px', left: marker.left + 'px', width: marker.width + 'px' }"
      >
        <button
          type="button"
          class="page-diff-removed-dot"
          :aria-expanded="String(open === marker.key)"
          :aria-label="`${goneLabel}: ${marker.blocks.length} ${marker.blocks.length === 1 ? 'block' : 'blocks'}`"
          @click="open = open === marker.key ? null : marker.key"
        >−</button>
        <div v-if="open === marker.key" class="page-diff-removed-card">
          <p class="text-xs font-semibold mb-2">{{ goneLabel }}</p>
          <div v-for="(block, i) of marker.blocks" :key="i" class="mb-2 last:mb-0">
            <AppDiffField v-for="field of block.fields" :key="field.name" :field="field" :condense="false" />
            <p v-if="!block.fields.length" class="text-xs text-base-content/60">A block with nothing to compare.</p>
          </div>
        </div>
      </div>
    </div>
    </div>
</template>

<script>
import { normaliseDiff } from '~/lib/diff'
import { anchorsOf } from '~/lib/diff-anchors'
import { findAnchor } from '~/lib/anchors'
import { diffResource, viewing } from '~/lib/revisions'

/** The margin mark each block status gets. */
const MARKED = ['changed', 'added', 'moved']

/**
 * The page's diff against live, drawn on the page.
 *
 * jsonapi_diff compares the revision on screen with the live one, and
 * @druxt-contrib/diff's normaliseDiff() turns that into blocks. A changed
 * field is marked word by word by `v-diff` in the paragraph's own wrapper
 * (mixins/diffable-field.js); this adds the rule in the margin beside each
 * changed block, and a marker where a block is gone.
 *
 * In a node preview the right side is the editor's unsaved edit, which
 * jsonapi_diff cannot name: druxtjsorg's `diff-preview` resource compares it
 * with the live page instead. The preview frame signs in with the editor's
 * Drupal session, so the diff is on whenever they turn it on there.
 */
export default {
  name: 'AppPageDiff',

  data: () => ({ removed: [], open: null, marked: [] }),

  computed: {
    editor: ({ $store }) => $store.state.editor,
    signedIn: ({ $auth }) => Boolean($auth && $auth.loggedIn),
    shown: ({ editor }) => viewing(editor.revisions, editor.version),
    /** The node being previewed, while @druxt-contrib/node-preview shows one. */
    previewUuid: ({ $store }) => {
      const preview = $store.state.druxtNodePreview
      return preview && preview.active ? preview.uuid : null
    },
    /** On while comparing something other than live itself. */
    active: ({ signedIn, editor, shown, previewUuid }) =>
      previewUuid ? editor.compare : signedIn && editor.compare && shown.kind !== 'live',
    /**
     * The live revision is the left side: what the reader of the site gets.
     * `rel:latest-version` is not it, because on a page with a draft the
     * latest version is the draft, and a draft compared with itself is empty.
     */
    leftVersion: ({ editor }) => {
      const live = viewing(editor.revisions, 'published').revision
      return live ? `id:${live.vid}` : null
    },
    /**
     * What a block the live page has and this view does not means: a draft
     * dropped it, an older revision never had it.
     */
    goneLabel: ({ shown, previewUuid }) =>
      previewUuid ? 'Removed in this preview' : shown.kind === 'draft' ? 'Removed in this draft' : 'Not in this revision',
    /** The jsonapi_diff version on the right: the draft, or a revision by id. */
    rightVersion: ({ shown }) => (shown.kind === 'draft' ? 'rel:working-copy' : shown.revision ? `id:${shown.revision.vid}` : null),
    // Both sides have to be known: a revision chosen by id has no right side
    // until the revision list has it.
    key: ({ editor, leftVersion, rightVersion, active, previewUuid }) => {
      if (!active) return null
      // The preview resource takes the live page as its left side itself.
      if (previewUuid) return `${previewUuid}@preview`
      return editor.page && leftVersion && rightVersion ? `${editor.page.uuid}@${leftVersion}..${rightVersion}` : null
    },
  },

  watch: {
    key: {
      handler(key) {
        this.clear()
        this.$store.commit('setEditorDiff', null)
        if (key) this.load()
      },
    },
    'editor.diff'() {
      // Paragraphs render after the diff lands; let them, then mark.
      this.$nextTick(() => setTimeout(() => this.mark(), 250))
    },
  },

  mounted() {
    this.onResize = () => this.mark()
    window.addEventListener('resize', this.onResize)
    if (this.key) this.load()
  },

  beforeDestroy() {
    window.removeEventListener('resize', this.onResize)
    this.clear()
  },

  methods: {
    /** What a reader hears a mark on the rail called. */
    markName(block, index, total) {
      const what = { changed: 'Changed', added: 'Added', moved: 'Moved', removed: this.goneLabel }[block.status] || block.status
      return `${what}, ${index + 1} of ${total}`
    },

    async load() {
      const key = this.key
      try {
        const headers = { Accept: 'application/vnd.api+json' }
        // A troubleshooting issue is a page too, of a node type of its own.
        const resource = diffResource(this.editor.page && this.editor.page.type)
        const { data } = this.previewUuid
          ? await this.$druxt.axios.get(`/jsonapi/diff-preview/${resource}/${this.previewUuid}`, { headers })
          : await this.$druxt.axios.get(`/jsonapi/diff/${resource}/${this.editor.page.uuid}`, {
            params: { leftVersion: this.leftVersion, rightVersion: this.rightVersion },
            headers,
          })
        const view = normaliseDiff(data)
        // `v-diff` marks what is rendered when the diff arrives, so hand it
        // over once the changed blocks are on the page.
        await this.rendered(view)
        if (key === this.key) this.$store.commit('setEditorDiff', view)
      } catch (e) {
        if (key === this.key) this.$store.commit('setEditorDiff', { error: true, blocks: [], rootFields: [] })
      }
    },

    /**
     * Resolves once every changed block is rendered, or after a few seconds.
     * Rendered means the anchor is in the document with content in it: text,
     * or an element, because an image block never has any text.
     */
    rendered(view) {
      const changed = (view.blocks || []).filter((b) => b.status === 'changed')
      const ready = () => changed.every((block) => {
        const el = anchorsOf(block).map((uuid) => findAnchor(document, { entity: uuid })).find(Boolean)
        return el && (el.textContent.trim() || el.children.length > 0)
      })
      return new Promise((resolve) => {
        const started = Date.now()
        const check = () => (ready() || Date.now() - started > 6000 ? setTimeout(resolve, 100) : setTimeout(check, 150))
        check()
      })
    },

    clear() {
      for (const el of this.marked) el.removeAttribute('data-diff')
      this.marked = []
      this.removed = []
      this.open = null
    },

    /** Margin rules on the blocks still on the page, and markers for the ones that are not. */
    mark() {
      const diff = this.editor.diff
      for (const el of this.marked) el.removeAttribute('data-diff')
      this.marked = []
      if (!this.active || !diff || !diff.blocks) return

      // The page renders the right side of the comparison, and a rebuilt
      // paragraph has a different uuid on each side, so the mark goes on the
      // uuid that is actually in the markup.
      for (const block of diff.blocks) {
        if (!MARKED.includes(block.status)) continue
        const el = anchorsOf(block).map((uuid) => findAnchor(document, { entity: uuid })).find(Boolean)
        if (!el) continue
        el.setAttribute('data-diff', block.status)
        this.marked.push(el)
      }

      // Removed blocks, grouped by the surviving block they sat beside. A
      // block whose field lost every sibling has no neighbour; it is shown
      // after the last block still on the page, or at the article when
      // nothing is, rather than not at all.
      const groups = new Map()
      const lastOnPage = () => {
        const els = diff.blocks
          .filter((b) => b.status !== 'removed')
          .map((b) => anchorsOf(b).map((uuid) => findAnchor(document, { entity: uuid })).find(Boolean))
          .filter(Boolean)
        return els[els.length - 1] || document.querySelector('article') || null
      }
      for (const block of diff.rebuilt ? [] : diff.blocks) {
        if (block.status !== 'removed') continue
        const hasNeighbour = Boolean(block.placeAfter || block.placeBefore)
        const neighbour = { placeUuids: block.placeUuids, uuid: block.placeAfter || block.placeBefore }
        const anchor = hasNeighbour ? anchorsOf(neighbour).find((uuid) => findAnchor(document, { entity: uuid })) : null
        const el = anchor ? findAnchor(document, { entity: anchor }) : lastOnPage()
        if (!el) continue
        const side = block.placeBefore && anchor ? 'before' : 'after'
        const key = anchor ? `${side}:${anchor}` : `after:${block.field || 'page'}`
        if (!groups.has(key)) groups.set(key, { key, el, side, blocks: [] })
        groups.get(key).blocks.push(block)
      }
      const removed = []
      for (const group of groups.values()) {
        const el = group.el
        const r = el.getBoundingClientRect()
        removed.push({
          key: group.key,
          blocks: group.blocks,
          top: (group.side === 'after' ? r.bottom : r.top) + window.scrollY - 8,
          left: r.left + window.scrollX - 34,
          width: Math.max(r.width, 320),
        })
      }
      this.removed = removed
    },
  },
}
</script>
