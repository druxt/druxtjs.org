<template>
  <div class="min-h-[70vh] grid place-items-center bg-base-200 px-4 py-12" role="status">Signing you in…</div>
</template>

<script>
/**
 * The OAuth callback: where an authorization code flow comes back to.
 *
 * It stands in for druxt-auth's own page at this path, which has no title
 * and nothing to keep it out of a search index. The auth middleware does the
 * work, as it does there.
 */
export default {
  name: 'CallbackPage',

  middleware: ['auth'],

  head() {
    // A step in signing in, with nothing to read: never indexed.
    return {
      title: 'Signing in',
      meta: [{ hid: 'robots', name: 'robots', content: 'noindex' }],
    }
  },
}
</script>
