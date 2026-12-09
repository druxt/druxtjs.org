<template>
  <!-- Open from the start: the editor placed it on the page on purpose. -->
  <div ref="demoPanel" class="not-prose my-6 w-full max-w-3xl mx-auto">
    <AppHomeTryDemoPanel
      :status="demo.status"
      :elapsed="demoElapsed"
      :reason="demo.reason"
      :variant="demoVariant"
      :title="demoProject.title"
      :description="demoProject.description"
      :poster="demoProject.poster"
      :embed-src="demoLinks.embed"
      :frame-allow="frameAllow"
      :open-href="demoLinks.open"
      :source-href="demoLinks.source"
      @start="startDemo()"
      @stop="stopDemo"
      @loaded="send({ type: 'loaded' })"
      @open-stackblitz="trackStackblitz"
      @source="trackSource"
    />
  </div>
</template>

<script>
import { demoFor, initial } from '~/lib/try-demo'
import demoPanel from '~/mixins/try-demo'

/**
 * A StackBlitz demo of a GitHub repository, as the front page's "Try it in
 * your browser" runs it, but open on the page with no fold-out. The Umami
 * demo when no repository is named.
 *
 * StackBlitz runs the frame only in a cross-origin isolated page, and only
 * the front page is sent isolated (server/isolation.js). On any other page
 * Start fails at once, with a link that opens the demo in a new tab.
 */
export default {
  mixins: [demoPanel],

  props: {
    repository: { type: String, default: undefined },
    branch: { type: String, default: undefined },
    heading: { type: String, default: undefined },
    description: { type: String, default: undefined },
  },

  data: () => ({
    demo: { ...initial(), open: true },
    demoOpened: true,
  }),

  computed: {
    demoProject: ({ repository, branch, heading, description }) =>
      demoFor({ repo: repository, branch, title: heading, description }),
  },
}
</script>
