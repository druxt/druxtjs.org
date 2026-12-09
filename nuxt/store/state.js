export default () => ({
  // Main menu items. components/app/Menu.vue derives active and open state
  // from the route.
  menu: [{
    component: 'NuxtLink',
    text: 'Home',
    icon: 'home',
    props: { to: '/' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'Tutorials',
    icon: 'tutorials',
    props: { to: '/tutorials' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'How-to guides',
    icon: 'how-to',
    props: { to: '/how-to' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'Modules',
    icon: 'modules',
    props: { to: '/modules' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'Components',
    icon: 'components',
    props: { to: '/components' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'API',
    icon: 'api',
    props: { to: '/api' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'Concepts',
    icon: 'explanation',
    props: { to: '/explanation' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'Playground',
    icon: 'playground',
    props: { to: '/playground' },
    children: [],
  },
  {
    component: 'NuxtLink',
    text: 'MCP server',
    icon: 'mcp',
    props: { to: '/mcp' },
    children: [],
  },
  {
    component: 'a',
    text: 'GitHub',
    icon: 'github',
    props: { href: 'https://github.com/druxt/druxt.js', target: '_blank' },
    children: [],
  },
  {
    component: 'a',
    text: 'Discord',
    icon: 'discord',
    // The branded host, which survives invite rotation.
    props: { href: 'https://discord.druxtjs.org', target: '_blank' },
    children: [],
  }],

  // Druxt modules with a page of their own on the site, populated by
  // nuxtServerInit from the module registry. The menu and the breadcrumb
  // read these.
  modules: [],

  // Every listed module, grouped by who maintains it, for the /modules index.
  moduleGroups: [],

  // Recently opened documents.
  recent: [],

  // Table of contents for the current document, read by components/app/Toc.vue.
  toc: [],

  // Recent search queries, read by components/app/Search.vue.
  searches: [],

  // The editor's view of the current page. `version` selects which revision
  // the frontend requests: the published default, the latest working copy
  // (draft), or a specific revision as `id:<vid>`.
  editor: {
    version: 'working-copy',
    revisions: [],
    page: null,
    // Whether the page shows its diff against live, and that diff, from
    // jsonapi_diff through @druxt-contrib/diff's normaliseDiff().
    compare: false,
    diff: null,
    // The Drupal workspace the editor reads the site in, or null for live.
    // Kept in a cookie by plugins/workspace.js.
    workspace: null,
  },

  // The sign-in dialog, opened from the header and by the auth middleware.
  signIn: false,
})
