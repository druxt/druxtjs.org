<script>
// Prose, for a Canvas page read from JSON:API: the component an editor
// places in Canvas, drawn as it is there.
import Component from '~/components/canvas/prose/index.vue'

export default {
  name: 'DruxtCanvasJsProse',
  extends: Component,
  // DruxtCanvasComponent also hands over `canvas`, the instance's own record.
  inheritAttrs: false,
}
</script>
