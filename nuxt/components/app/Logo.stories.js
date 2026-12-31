import AppLogo from './Logo.vue'

export default {
  title: 'App/Logo',
  component: AppLogo,
}

const Template = (args, { argTypes }) => ({
  props: Object.keys(argTypes),
  components: { AppLogo },
  // The mark has no size of its own. This is the width the front page's hero gives it.
  template: '<AppLogo v-bind="$props" class="w-20" />'
})

export const Default = Template.bind({})
