<template>
  <!-- The Browser demo points nowhere off the site until the demo starts: its
       poster is the site's own file, and the frame is mounted only once Start
       is pressed. An example from the registry may keep its poster elsewhere,
       and the examples list draws this panel only once a reader runs one.
       Lifted over the page, the same element turns into a dialog, with no
       element around the frame added or taken away, so the frame never reloads. -->
  <div
    class="rounded-box border border-base-300 bg-base-100 text-left overflow-hidden"
    :class="overlay ? 'fixed z-[75] flex flex-col shadow-2xl' : 'relative'"
    :style="overlay ? { top: '2vh', left: '2vw', width: '96vw', height: '96vh' } : null"
    :role="overlay ? 'dialog' : null"
    :aria-modal="overlay ? 'true' : null"
    :aria-label="overlay ? title : null"
    :tabindex="overlay ? '-1' : null"
    data-try-panel
  >
    <!-- A browser window's title bar: its three dots, the demo's name and its
         state, with the controls that move the demo or end it. -->
    <div class="flex flex-shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 border-b border-base-300 bg-base-200 text-sm">
      <span aria-hidden="true" class="flex flex-shrink-0 gap-1.5">
        <span class="inline-block w-2.5 h-2.5 rounded-full bg-base-300" />
        <span class="inline-block w-2.5 h-2.5 rounded-full bg-base-300" />
        <span class="inline-block w-2.5 h-2.5 rounded-full bg-base-300" />
      </span>
      <span class="min-w-0 flex-1 truncate">{{ title }}</span>
      <!-- The state's name, announced as it changes. The elapsed time is kept
           out of it, so it is not read out every second. A link alone starts
           nothing in the page, so it has no state to name. -->
      <span v-if="!linkOnly" class="flex flex-shrink-0 items-center gap-2 text-base-content/70">
        <span aria-hidden="true" class="inline-block w-2 h-2 rounded-full" :class="dot" />
        <span role="status" data-try-state>{{ stateName }}</span>
      </span>
      <span v-if="overlay || framed" class="flex flex-shrink-0 flex-wrap items-center gap-x-4 gap-y-1" data-try-toolbar>
        <template v-if="overlay">
          <a v-if="framed" :href="openHref" target="_blank" rel="noopener" @click="$emit('open-stackblitz', 'toolbar')">Open in a new tab</a>
          <button v-if="framed" type="button" class="link link-hover" @click="$emit('stop')">Stop</button>
          <button ref="close" type="button" class="btn btn-xs" @click="$emit('close')">Close</button>
        </template>
        <button v-else ref="lift" type="button" class="btn btn-xs" @click="$emit('lift')">Full window</button>
      </span>
    </div>

    <!-- The page cannot tell when StackBlitz has the site ready, so this
         stays for as long as the frame does. -->
    <p v-if="status === 'loaded'" class="flex-shrink-0 px-4 py-2 border-b border-base-300 bg-base-200 text-sm text-base-content/80" data-try-note>
      The demo runs below in StackBlitz. Its first start takes about two minutes.
    </p>

    <!-- While the demo starts, the frame loads under the poster. Before the
         start this has the poster's shape, up to a height that leaves the
         section in view. A started demo has most of the window's height,
         and over the page it fills the space under the title bar. -->
    <div
      class="relative"
      :class="overlay ? 'flex-1 min-h-0' : null"
      :style="frameStyle"
      data-try-frame
    >
      <!-- Under the poster the frame loads, and takes no focus and no Tab
           until the poster is gone. It is credentialless: the browser sends
           StackBlitz no cookies, and every Start loads as it does in a
           private window. With a profile's own cookies, a first Start was
           refused the frame until the page was reloaded. -->
      <iframe
        v-if="framed"
        :src="embedSrc"
        :allow="frameAllow"
        credentialless
        :inert="status !== 'loaded'"
        :title="`${title}, on StackBlitz`"
        class="absolute inset-0 block w-full h-full border-0"
        @load="$emit('loaded')"
      />

      <!-- Before the demo starts, a narrow screen has the card along the
           foot of the poster under a light veil, so the poster shows what
           the demo is. A wide one has room for the card in the middle. The
           card's own margins place it, so in a space too short for it the
           card starts at the top and the space scrolls. -->
      <div
        v-if="status !== 'loaded'"
        class="absolute inset-0 flex justify-center overflow-y-auto text-center p-2 sm:p-3"
      >
        <!-- The site as a window of this width shows it: its desktop layout
             in a wide window, where the narrow picture would be stretched. -->
        <picture v-if="poster">
          <source v-if="posterWide" :srcset="posterWide" media="(min-width: 1024px)" width="1920" height="720">
          <img :src="poster" alt="" width="760" height="560" class="absolute inset-0 w-full h-full object-cover object-top">
        </picture>
        <!-- Before the start the poster shows nearly clear, as the picture of
             what will run. Once the frame loads under it, a paler veil sets
             the picture back. The card is solid enough that the poster's own
             text does not show through it. -->
        <div class="absolute inset-0" :class="status === 'poster' ? 'bg-neutral/10' : 'bg-base-100/70'" data-try-veil />

        <div
          class="relative min-w-0 px-4 sm:px-6 sm:py-5 max-w-lg rounded-box border border-base-300 bg-base-100/95 shadow-xl text-base-content flex flex-col items-center"
          :class="status === 'poster' ? 'mt-auto sm:my-auto w-full sm:w-auto py-3 gap-2 sm:gap-3' : 'my-auto py-4 gap-3'"
        >
          <template v-if="linkOnly">
            <p class="text-base sm:text-xl font-semibold">{{ description }}, running in your browser</p>
            <p class="text-xs sm:text-sm text-base-content/80">It opens in StackBlitz in a new tab. The first start takes about two minutes, and nothing is installed on your machine.</p>
            <a :href="openHref" target="_blank" rel="noopener" class="btn btn-primary" @click="$emit('open-stackblitz', 'poster')">Open the demo</a>
            <p v-if="variant === 'link-phone'" class="text-sm text-base-content/80" data-try-link-note>It works best on a computer.</p>
          </template>

          <template v-else-if="linked">
            <p class="text-base sm:text-lg font-semibold">{{ description }}, running in a browser</p>
            <a :href="openHref" target="_blank" rel="noopener" class="btn btn-primary btn-sm h-auto py-2 whitespace-normal" @click="$emit('open-stackblitz', 'poster')">Open the demo in StackBlitz</a>
            <p class="text-xs sm:text-sm text-base-content/80" data-try-link-note>{{ linkNote }}</p>
          </template>

          <template v-else-if="status === 'poster'">
            <p class="text-base sm:text-xl font-semibold">{{ description }}, running in this tab</p>
            <p class="text-sm text-base-content/80">The first start takes about two minutes. Nothing is installed on your machine.</p>
            <button type="button" class="btn btn-primary" @click="$emit('start')">Start the demo</button>
          </template>

          <template v-else-if="status === 'starting'">
            <p class="text-xl font-semibold">Starting the demo <span class="font-mono font-normal" data-try-elapsed>{{ elapsed }}</span></p>
            <p class="text-sm text-base-content/80">StackBlitz is loading. It then installs and builds the site in this frame.</p>
            <button type="button" class="btn btn-sm btn-ghost border-base-content/30" @click="$emit('stop')">Stop</button>
          </template>

          <template v-else-if="status === 'failed'">
            <p class="text-xl font-semibold">The demo could not start in this browser</p>
            <p class="text-sm text-base-content/80" data-try-reason>{{ reasonText }}</p>
            <div class="flex flex-wrap justify-center gap-2">
              <button type="button" class="btn btn-primary btn-sm" @click="$emit('start')">Try again</button>
              <a :href="openHref" target="_blank" rel="noopener" class="btn btn-sm btn-ghost border-base-content/30" @click="$emit('open-stackblitz', 'failed')">Open in a new tab</a>
              <AppLink :to="localTo" class="btn btn-sm btn-ghost border-base-content/30">Run it locally</AppLink>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- Over the page, the title bar has these links. -->
    <div v-if="!overlay" class="flex flex-wrap items-center gap-4 px-4 py-2 border-t border-base-300 text-sm">
      <template v-if="status === 'loaded'">
        <a :href="openHref" target="_blank" rel="noopener" @click="$emit('open-stackblitz', 'running')">Open in a tab</a>
        <button type="button" class="link link-hover" @click="$emit('stop')">Stop</button>
      </template>
      <template v-else>
        <a v-if="!linkOnly" :href="openHref" target="_blank" rel="noopener" @click="$emit('open-stackblitz', 'footer')">Open in StackBlitz</a>
        <a :href="sourceHref" target="_blank" rel="noopener" @click="$emit('source')">Source</a>
      </template>
    </div>
  </div>
</template>

<script>
/** The name each state shows beside the panel's title. */
const STATE_NAMES = {
  poster: 'Not started',
  starting: 'Starting',
  loaded: 'Open in StackBlitz',
  failed: 'Could not start',
}

/** Why the demo did not start, in plain words, by the reason lib/try-demo.js gives. */
const REASONS = {
  timeout:
    'StackBlitz did not load within a minute. A slow connection can cause this, as can a browser setting or extension that blocks third-party cookies or scripts.',
  isolation:
    'StackBlitz runs the demo only in a page kept apart from other sites, and the browser did not keep this one apart. It can still open in StackBlitz in a new tab.',
}

/** The note under the link, by the variant that links to StackBlitz. */
const LINK_NOTES = {
  phone: 'The full demo takes about two minutes to start, and works best on a computer.',
  tab: 'The demo opens in StackBlitz in a new tab. The first start takes about two minutes.',
}

/**
 * The demo panel, drawn for one state: its poster, starting, loaded in a
 * StackBlitz frame, or failed. A phone, and a browser StackBlitz cannot embed
 * the demo in, get a link to StackBlitz in place of Start.
 *
 * It is drawn in one of two views: in the section, where a started demo is
 * taller and has Full window, or over the page as a dialog, with Close.
 *
 * It holds no state of its own: lib/try-demo.js moves it from one state to
 * the next, and it emits `start`, `stop`, `loaded`, `lift` and `close` for
 * that. It emits `open-stackblitz`, with where the link was, and `source`
 * when a reader follows those links.
 */
export default {
  props: {
    status: { type: String, default: 'poster', validator: (value) => value in STATE_NAMES },
    // Where the panel is: in the `section`, or as an `overlay` over the page.
    view: { type: String, default: 'section', validator: (value) => ['section', 'overlay'].includes(value) },
    // The time since the start, already formatted.
    elapsed: { type: String, default: '0:00' },
    reason: { type: String, default: null },
    // How the demo is offered, from lib/try-demo.js: `embed` in a frame,
    // `phone` and `tab` as a link beside the frame's states, `link` and
    // `link-phone` as a link alone while the frame is off.
    variant: { type: String, default: 'embed', validator: (value) => ['embed', 'phone', 'tab', 'link', 'link-phone'].includes(value) },
    title: { type: String, required: true },
    // What runs, as the poster's headline begins: "A whole Druxt site,
    // running in this tab".
    description: { type: String, default: 'A whole Druxt site' },
    // The image behind the poster's text: the site's own for the Umami
    // demo, the registry's for an example, and none for a demo without one.
    poster: { type: String, default: '' },
    // The same in a wide window, none to show the one image at every width.
    posterWide: { type: String, default: '' },
    embedSrc: { type: String, required: true },
    // The frame's permissions, lib/try-demo.js's FRAME_ALLOW.
    frameAllow: { type: String, default: '' },
    openHref: { type: String, required: true },
    sourceHref: { type: String, required: true },
    localTo: { type: String, default: '/tutorials/getting-started' },
  },

  computed: {
    stateName: ({ status }) => STATE_NAMES[status],
    reasonText: ({ reason }) => REASONS[reason] || REASONS.timeout,
    framed: ({ status }) => status === 'starting' || status === 'loaded',
    overlay: ({ view }) => view === 'overlay',
    frameStyle({ overlay, framed }) {
      if (overlay) return null
      // A started demo: the whole panel fits the window under the site's header.
      if (framed) return { width: '100%', height: 'calc(100vh - 15rem)', minHeight: '480px' }
      return { width: '100%', aspectRatio: '760 / 560', minHeight: '320px', maxHeight: 'min(32rem, 70vh)' }
    },
    // A link in place of Start, offered only before anything has started.
    linked: ({ status, variant }) => status === 'poster' && variant !== 'embed',
    // The frame is off: the panel only links to the demo on StackBlitz.
    linkOnly: ({ variant }) => variant === 'link' || variant === 'link-phone',
    linkNote: ({ variant }) => LINK_NOTES[variant],
    dot: ({ status }) =>
      ({
        poster: 'bg-base-300',
        starting: 'bg-warning animate-pulse',
        loaded: 'bg-success',
        failed: 'bg-error',
      })[status],
  },
}
</script>
