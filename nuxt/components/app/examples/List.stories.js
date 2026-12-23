import AppExamplesList from './List.vue'
// Test data: three made-up examples across three Druxt lines, one of them on
// a compat branch, one that cannot run in a browser tab, and one with a UI
// framework and a feature the registry has no name for.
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

// A registry of one example on one line: nothing to filter by.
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
