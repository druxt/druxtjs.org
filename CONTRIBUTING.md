# Contributing

Thanks for helping. This repository is the [druxtjs.org](https://druxtjs.org)
documentation site, with a Drupal backend and a Nuxt frontend. The backend
stores the content model and the site's configuration.

## Repositories

| Change                                                                              | Where it goes                                                                                                                                                |
| ----------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The text of a documentation page                                                    | Drupal, where editors change it. The database is the source of truth, and page text is not taken as a pull request yet, so report a mistake as an issue here |
| A Druxt Nuxt module                                                                 | [druxt/druxt.js](https://github.com/druxt/druxt.js)                                                                                                          |
| The Druxt Drupal module                                                             | [drupal.org/project/druxt](https://www.drupal.org/project/druxt)                                                                                             |
| The frontend, the content model, the editing experience or the site's configuration | This repository. Open an issue or a pull request on [druxt/druxtjs.org](https://github.com/druxt/druxtjs.org)                                                |

## Getting set up

The [README](README.md#get-involved) has three ways to run the site: a dev
container, mise, or by hand. Each ends with the same commands:

```bash
npm install
npm run setup
npm run dev
```

`npm install` also enables the git hooks. If you skipped install scripts, run
`npm run hooks:install` to enable them.

[docs/backend.md](docs/backend.md) covers page history and previews.

## Before you push

```bash
npm run lint           # every linter except prose
npm test               # node tests
npm run lint:prose     # Vale, after `npm run lint:prose:install` once
```

The pre-commit hook runs the first two. The pipeline also runs the guardrail
tests in `tests/`, PHPUnit in `drupal/`, commit message and YAML lint, a
secret scan, and a provision from the committed configuration. To run
PHPUnit yourself, run `vendor/bin/phpunit` in `drupal/` after
`.devtools/assemble`.

## Commit messages

[Conventional Commits](https://www.conventionalcommits.org). The commit-msg
hook checks them, and the pipeline checks every commit in the merge request.

Title a pull request the same way. Squash merges make the title the commit
subject. A prose title passes review and then breaks the next push to the
target branch.

## Configuration

A change made through the admin UI stays in the database until you export it.
Run `vendor/bin/drush config:export` in `drupal/`, and commit
`drupal/config/sync/` with the change that needed it.

## Releases

The site is versioned by [Semantic Versioning](https://semver.org/), and
`CHANGELOG.md` records every version. Releases before 1.0.0 count up toward
the launch of Druxt 1.0.0, which the site will celebrate as its own 1.0.0.

A release dates the changelog's Unreleased section, bumps the `version` in
both `package.json` files, and tags the commit `v` followed by the number, such
as `v0.9.0`. It also moves the `vale off` comment in the changelog up, to
above the newly dated entry. The prose lint then still reads the Unreleased
section alone.

## What not to put in a file

This repository is public. A tracked file never names anything that resolves
only on a private network. That covers URLs, comments and patch descriptions
alike. `npm run lint:private` checks this and runs in the pipeline. To
cite something internal, describe it without the URL. A public equivalent,
such as a drupal.org issue, can be linked instead.

No commit, pull request or merge request description, or file may credit an
AI tool as an author or co-author. `npm run lint:attribution` checks this.
