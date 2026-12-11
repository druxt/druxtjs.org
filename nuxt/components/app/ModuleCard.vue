<template>
  <div class="group rounded-box border border-base-300 bg-base-100 p-5 flex flex-col gap-3 hover:border-primary hover:shadow-lg transition-all">
    <div class="flex items-center gap-3">
      <span class="w-9 h-9 rounded-btn bg-base-200 text-primary-focus grid place-items-center">
        <component :is="icon" class="w-5 h-5" />
      </span>
      <h3 class="text-lg font-semibold" v-text="module.title" />
    </div>

    <p class="text-sm text-base-content/70 flex-1" v-text="module.description" />

    <p v-if="module.range" class="text-xs text-base-content/60" v-text="module.range" />

    <!-- Each link only where its page exists: a module without generated
         documentation links to its own website instead. -->
    <div class="flex flex-wrap gap-2 pt-1">
      <NuxtLink v-if="module.dir" class="btn btn-sm btn-secondary" :to="module.dir">Module docs</NuxtLink>
      <AppLink v-else-if="module.website" class="btn btn-sm btn-secondary" :to="module.website">Website</AppLink>
      <NuxtLink v-if="module.api" class="btn btn-sm btn-ghost" :to="module.api">API</NuxtLink>
      <NuxtLink v-if="module.changelog" class="btn btn-sm btn-ghost" :to="module.changelog">Changelog</NuxtLink>
    </div>
  </div>
</template>

<script>
// Imported statically: the pick is dynamic by data, which auto-import
// template scanning cannot see.
import { moduleIcon } from './icon/module'

export default {
  props: {
    /**
     * A card from utils/module-registry: { name, title, description, range,
     * website, dir, api, changelog }, where each link is null without a page
     * and the range is null on a card built from the site's docs alone.
     */
    module: { type: Object, required: true },
  },

  computed: {
    pkg: ({ module }) => module.name,

    /**
     * The module's icon component; the core mark covers unknown packages.
     *
     * @param {object} vm - The component ViewModel.
     * @param {string} vm.pkg - The registry key, which is the package directory name.
     * @returns {object} The icon component.
     */
    icon: ({ pkg }) => moduleIcon(pkg),
  },
}
</script>
