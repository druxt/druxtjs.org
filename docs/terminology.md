# Terminology

The words the documentation writes one way. The prose lint enforces the
first table through `vale/styles/druxtjs/Terms.yml`. The second table is
guidance, for words whose right and wrong uses look the same to a pattern.

Each name is spelt as the project that owns it spells it in its own
documentation.

## Enforced

| Write             | Not                                    |
| ----------------- | -------------------------------------- |
| JSON:API          | `JSON API`, `JSONAPI`                  |
| JavaScript        | `Javascript`                           |
| TypeScript        | `Typescript`                           |
| GitHub            | `Github`                               |
| npm               | `NPM`                                  |
| OAuth             | `Oauth`                                |
| Simple OAuth      | `Simple Oauth`                         |
| Decoupled Router  | `decoupled router`                     |
| Nuxt              | `NuxtJS`                               |
| Vue               | `VueJS`                                |
| Node.js           | `NodeJS`                               |
| Tailwind CSS      | `TailwindCSS`                          |
| Vue DevTools      | `Vue Devtools`, `Vue devtools`         |
| Vuex              | `vuex`, outside code                   |
| webpack           | `Webpack`, unless it starts a sentence |
| frontend          | `front-end`, `front end`               |
| backend           | `back-end`, `back end`                 |
| wrapper component | `theme component`                      |
| to set up         | `to setup`                             |
| login             | `log-in`                               |

## Guidance

| Term                 | Use                                                                                                                                              |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| Nuxt, Vue            | "Nuxt" and "Vue" in prose. "Nuxt.js" and "Vue.js" only where the phrase is what a reader searches for, such as the front page's title.           |
| Druxt, DruxtJS       | "Druxt" for the framework. "DruxtJS" for the site, the organisation and the labels Drupal shows, such as a permission's name.                    |
| Node.js              | "Node.js" on its own, "Node" with a version, as in "Node 16".                                                                                    |
| log in, login        | "log in" for the verb, as Drupal's own form says, and "login" for the noun. "Sign in" only for a button that says it.                            |
| set up, setup        | "set up" for the verb and "setup" for the noun.                                                                                                  |
| Drush, axios         | "Drush" for the tool and `drush` in a command. "axios" for the package, as npm lists it.                                                         |
| wrapper              | "wrapper component" on first mention, then "wrapper".                                                                                            |
| server-rendered      | "server-rendered" in prose. "SSR" after the page has spelt it out once.                                                                          |
| fully decoupled      | The site's phrase for what Druxt is. "Headless" only in a sentence that compares the two.                                                        |
| view mode, display   | "view mode" for a named mode and "display" for its settings, as Drupal's interface has them. "display mode" covers view and form modes together. |
| content type, bundle | "content type" for a node's, "bundle" when the point holds for any entity type, and "resource type" for the JSON:API name.                       |
| Views, view          | "Views" for Drupal's module and "a view" for one listing.                                                                                        |
