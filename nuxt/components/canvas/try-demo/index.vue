<template>
  <AppTryDemo v-bind="$props" />
</template>

<script>
// Canvas passes each input in camel case. One an editor left empty is left
// out, so the wrapped component's own default applies.
export default {
  props: {
    repository: { type: String, default: undefined },
    branch: { type: String, default: undefined },
    heading: { type: String, default: undefined },
    description: { type: String, default: undefined },
  },
}
</script>
