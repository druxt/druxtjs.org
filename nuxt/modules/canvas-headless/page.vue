<template>
  <main>
    <CanvasPage :path="path" :page="page" :session="session" />
  </main>
</template>

<script>
// A Canvas page at its own path.
import CanvasPage from './CanvasPage'
import load from './load'
import layout from './layout'
import { FRONT_PATH } from './front'

export default {
  components: { CanvasPage },

  layout,

  async asyncData({ route, req, error, redirect }) {
    const path = route.fullPath.split('#')[0]
    let data = await load(path, req)
    if (!data.page) return error({ statusCode: 404, message: 'Not found' })
    // A path Drupal redirects has no content of its own. A page with an alias
    // is one: Drupal redirects its own path there, and DruxtRouter renders the
    // alias from JSON:API. In a draft session the editor's draft is drawn
    // here instead, where the editor opened it, since only this page reads it.
    const { redirect: to } = data.page
    if (to && data.session.enabled && to.url !== FRONT_PATH) {
      data = await load(to.url, req)
      if (data.page && !data.page.redirect) return { ...data, path: to.url }
    }
    if (to) return redirect(to.statusCode || 302, to.url)
    return { ...data, path }
  },

  head() {
    return { title: (this.page && this.page.head && this.page.head.title) || '' }
  },
}
</script>
