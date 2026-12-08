<template>
  <AppPageHeader :title="heading || ''" :description="lead" />
</template>

<script>
// A page's title and lead, as a documentation page shows its own. Canvas
// passes each input in camel case, and leaves out one an editor left empty.
export default {
  props: {
    heading: { type: String, default: undefined },
    lead: { type: String, default: undefined },
  },
}
</script>
