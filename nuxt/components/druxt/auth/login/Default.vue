<template>
  <!-- In the sign-in dialog, the form alone. -->
  <AppSignInForm v-if="dialog" />

  <!-- At the sign-in path: where an expired session, a deep link or the auth middleware lands. -->
  <div v-else class="min-h-[70vh] grid place-items-center bg-base-200 px-4 py-12">
    <div class="w-full max-w-[360px] bg-base-100 border border-base-300 rounded-2xl shadow-sm p-6">
      <AppSignInForm :destination="destination">
        <template v-if="$route.query.destination" #lead>Sign in to go back to where you were.</template>
      </AppSignInForm>
    </div>
  </div>
</template>

<script>
/**
 * DruxtAuthLogin's wrapper: the site's sign-in form, for druxt-auth's own
 * sign-in page and for the dialog the header opens.
 *
 * The form signs in itself. DruxtAuthLogin's `submit` sends the credentials
 * the authorization code flow takes, and this site signs in with the
 * password grant, which takes others.
 */
export default {
  name: 'DruxtAuthLoginDefault',

  // DruxtAuthLogin's own props for a wrapper, declared so none becomes an attribute.
  props: {
    busy: { type: Boolean, default: false },
    capabilities: { type: Object, default: () => ({}) },
    credentials: { type: Object, default: () => ({}) },
    error: { type: String, default: null },
    reset: { type: Boolean, default: false },
    submit: { type: [Function, Object], default: undefined },
    resetPassword: { type: [Function, Object], default: undefined },
  },

  head() {
    if (this.dialog) return {}
    return { title: 'Sign in', meta: [{ hid: 'robots', name: 'robots', content: 'noindex' }] }
  },

  computed: {
    dialog: ({ $attrs }) => $attrs['data-dialog'] !== undefined,
    /** A path on this site only, or home. */
    destination: ({ $route, $auth }) => {
      const wanted = String($route.query.destination || ($auth && $auth.$storage.getUniversal('redirect')) || '/')
      return wanted.startsWith('/') && !wanted.startsWith('//') ? wanted : '/'
    },
  },
}
</script>
