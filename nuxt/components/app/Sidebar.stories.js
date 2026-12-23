import AppSidebar from './Sidebar.vue'
import { SIDEBAR_KEY, sidebarMode } from '~/utils/sidebar'

// The choice stored in this browser, when it lets a page read one.
const stored = () => {
  try {
    return window.localStorage.getItem(SIDEBAR_KEY)
  } catch (e) {
    return null
  }
}

export default {
  title: 'App/Sidebar',
  component: AppSidebar,
}

const Template = (args, { argTypes }) => ({
  props: Object.keys(argTypes),
  components: { AppSidebar },
  template: '<AppSidebar v-bind="$props" />'
})

export const Default = Template.bind({})

// The strip of icons the sidebar collapses to, from 1024px: in a narrower
// preview the sidebar is the drawer. Storybook runs the site's inline script,
// which sets the mode on the root element, so the story asks for the strip the
// way a page would: as the default. A choice stored in this browser, made with
// the button in either story, wins over it.
export const Collapsed = (args, { argTypes }) => ({
  props: Object.keys(argTypes),
  components: { AppSidebar },
  template: '<AppSidebar v-bind="$props" />',
  beforeMount() {
    const root = document.documentElement
    root.setAttribute('data-sidebar-default', 'collapsed')
    root.setAttribute('data-sidebar', sidebarMode(stored(), 'collapsed'))
  },
  destroyed() {
    const root = document.documentElement
    root.removeAttribute('data-sidebar-default')
    root.setAttribute('data-sidebar', sidebarMode(stored(), null))
  },
})
