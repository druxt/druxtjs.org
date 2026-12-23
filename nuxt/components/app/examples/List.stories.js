import AppExamplesList from './List.vue'
// Test data: three made-up examples across three Druxt lines. One is on
// several lines, a compat branch among them. One cannot run in a browser
// tab, and has a UI framework and a feature the registry has no name for.
// One has no screenshot and nothing to preview, so its card draws what it is
// built with and it runs in StackBlitz's editor alone. The screenshots are
// the site's own file, so a story asks nothing of another site.
import registry from './registry.fixture.json'

export default {
  title: 'App/Examples/List',
  component: AppExamplesList,
}

const Template = (args, { argTypes }) => ({
  props: Object.keys(argTypes),
  components: { AppExamplesList },
  template: '<AppExamplesList v-bind="$props" />'
})

const text = {
  heading: 'Run an example',
  text: 'Each example is a Druxt app on a mock Drupal. Run one in this tab, or open its code.'
}

export const Default = Template.bind({})
Default.args = { ...text, registry }

// A registry with nothing in it yet, or a local build without one.
export const NoExamples = Template.bind({})
NoExamples.args = { ...text, registry: null }

// A registry of one example on one line: nothing to filter by, and a card
// with no screenshot.
export const OneExample = Template.bind({})
OneExample.args = {
  ...text,
  registry: { labels: registry.labels, lines: [{ druxt: '0.x', examples: [registry.lines[0].examples[0]] }] }
}

export const Loading = Template.bind({})
Loading.args = { ...text, registry: null, loading: true }

// A registry the page could not read.
export const Failed = Template.bind({})
Failed.args = { ...text, registry: null, failed: true }
