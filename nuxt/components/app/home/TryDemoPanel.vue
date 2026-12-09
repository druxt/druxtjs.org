<template>
  <!-- Nothing here points off the site until the demo starts: the poster is
       the site's own file, and the frame is mounted only once Start is pressed. -->
  <div class="rounded-box border border-base-300 bg-base-100 text-left overflow-hidden">
    <div class="flex items-center gap-2 px-4 py-2 border-b border-base-300 text-sm">
      <span v-if="!linkOnly" aria-hidden="true" class="inline-block w-2 h-2 rounded-full flex-shrink-0" :class="dot" />
      <span class="min-w-0 truncate">{{ title }}</span>
      <!-- The state's name, announced as it changes. The elapsed time is kept
           out of it, so it is not read out every second. A link alone starts
           nothing in the page, so it has no state to name. -->
      <span v-if="!linkOnly" role="status" class="ml-auto flex-shrink-0 text-base-content/70" data-try-state>{{ stateName }}</span>
    </div>

    <!-- The page cannot tell when StackBlitz has the site ready, so this
         stays for as long as the frame does. -->
    <p v-if="status === 'loaded'" class="px-4 py-2 border-b border-base-300 bg-base-200 text-sm text-base-content/80" data-try-note>
      The demo runs below in StackBlitz. Its first start takes about two minutes.
    </p>

    <!-- While the demo starts, the frame loads under the poster. -->
    <div class="relative" :style="linked ? { width: '100%', aspectRatio: '760 / 560', minHeight: '320px' } : { height: '560px' }">
      <iframe
        v-if="framed"
        :src="embedSrc"
        :allow="frameAllow"
        :title="`${title}, on StackBlitz`"
        class="block w-full h-full border-0"
        @load="$emit('loaded')"
      />

      <div v-if="status !== 'loaded'" class="absolute inset-0 flex items-center justify-center text-center p-2 sm:p-3">
        <img v-if="poster" :src="poster" alt="" width="760" height="560" class="absolute inset-0 w-full h-full object-cover object-top">
        <!-- A dark veil, and a darker card behind the text, so the poster's own
             text does not show through it. -->
        <div class="absolute inset-0 bg-neutral/80" />

        <div class="relative min-w-0 px-4 sm:px-6 py-4 sm:py-5 max-w-lg rounded-box bg-neutral/95 shadow-lg text-neutral-content flex flex-col items-center gap-3">
          <template v-if="linkOnly">
            <p class="text-lg sm:text-xl font-semibold">{{ description }}, running in your browser</p>
            <p class="text-sm opacity-90">It opens in StackBlitz in a new tab. The first start takes about two minutes, and nothing is installed on your machine.</p>
            <a :href="openHref" target="_blank" rel="noopener" class="btn btn-primary" @click="$emit('open-stackblitz', 'poster')">Open the demo</a>
            <p v-if="variant === 'link-phone'" class="text-sm opacity-90" data-try-link-note>It works best on a computer.</p>
          </template>

          <template v-else-if="linked">
            <p class="text-lg font-semibold">{{ description }}, running in a browser</p>
            <a :href="openHref" target="_blank" rel="noopener" class="btn btn-primary btn-sm h-auto py-2 whitespace-normal" @click="$emit('open-stackblitz', 'poster')">Open the demo in StackBlitz</a>
            <p class="text-sm opacity-90" data-try-link-note>{{ linkNote }}</p>
          </template>

          <template v-else-if="status === 'poster'">
            <p class="text-xl font-semibold">{{ description }}, running in this tab</p>
            <p class="text-sm opacity-90">The first start takes about two minutes. Nothing is installed on your machine.</p>
            <button type="button" class="btn btn-primary" @click="$emit('start')">Start the demo</button>
          </template>

          <template v-else-if="status === 'starting'">
            <p class="text-xl font-semibold">Starting the demo <span class="font-mono font-normal" data-try-elapsed>{{ elapsed }}</span></p>
            <p class="text-sm opacity-90">StackBlitz is loading. It then installs and builds the site in this frame.</p>
            <button type="button" class="btn btn-sm btn-ghost border-neutral-content/40" @click="$emit('stop')">Stop</button>
          </template>

          <template v-else-if="status === 'failed'">
            <p class="text-xl font-semibold">The demo could not start in this browser</p>
            <p class="text-sm opacity-90" data-try-reason>{{ reasonText }}</p>
            <div class="flex flex-wrap justify-center gap-2">
              <button type="button" class="btn btn-primary btn-sm" @click="$emit('start')">Try again</button>
              <a :href="openHref" target="_blank" rel="noopener" class="btn btn-sm btn-ghost border-neutral-content/40" @click="$emit('open-stackblitz', 'failed')">Open in a new tab</a>
              <AppLink :to="localTo" class="btn btn-sm btn-ghost border-neutral-content/40">Run it locally</AppLink>
            </div>
          </template>
        </div>
      </div>
    </div>

    <div class="flex flex-wrap items-center gap-4 px-4 py-2 border-t border-base-300 text-sm">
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
 * The demo panel, drawn for one state: its poster, starting,
 * loaded in a StackBlitz frame, or failed. A phone, and a browser StackBlitz
 * cannot embed the demo in, get a link to StackBlitz in place of Start. It holds no state of its own:
 * lib/try-demo.js moves it from one to the next, and it emits `start`,
 * `stop` and `loaded` for that. It emits `open-stackblitz`, with where the
 * link was, and `source` when a reader follows those links.
 */
export default {
  props: {
    status: { type: String, default: 'poster', validator: (value) => value in STATE_NAMES },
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
    // The site's own image behind the poster's text, none for a demo that
    // has no image of its own.
    poster: { type: String, default: '' },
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
