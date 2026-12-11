<template>
  <div>
    <NuxtContent v-if="document.body" class="prose mb-10" :document="document" />

    <!-- Grouped by who maintains each module, as the registry records it. -->
    <section v-for="group of groups" :key="group.type" class="mb-10">
      <h2 :id="'modules-' + group.type" class="text-xl font-semibold" v-text="group.heading" />
      <p class="mt-1 mb-4 text-sm text-base-content/70" v-text="group.who" />
      <div class="grid gap-4 sm:grid-cols-2">
        <AppModuleCard v-for="module of group.modules" :key="module.name" :module="module" />
      </div>
    </section>

    <p v-if="!groups.length" class="text-base-content/70">No modules are listed right now.</p>
  </div>
</template>

<script>
import { seoHead } from '~/utils/seo'
import { documentDescription } from '~/utils/content'
export default {
  name: 'AppModulesIndex',

  async asyncData({ $content, error, store, route }) {
    let document
    try {
      document = await $content('modules/', 'README').fetch()
    } catch (e) {
      return error({ statusCode: 404, message: 'Document not found' })
    }

    store.commit('addRecent', { text: document.title, to: route.path })
    store.commit('setToc', document.toc || [])

    return { document }
  },

  head() {
    return seoHead({
      title: this.document.title,
      description: documentDescription(this.document),
      path: this.$route.path,
    })
  },

  computed: {
    groups: ({ $store }) => $store.state.moduleGroups || [],
  },
}
</script>
