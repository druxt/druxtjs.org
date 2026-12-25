# The generated half of the documentation: docgen over druxt.js at `docgenRef`,
# the release the site installs. Its source links point at that commit, not HEAD.
FROM amazeeio/node:16-builder@sha256:4dd9a540c732a011258fec4ef1465bda8641c91c77939ca9e494c53a2ff7ef1c AS api
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0 CYPRESS_INSTALL_BINARY=0 HUSKY=0
COPY docs-source.json /tmp/docs-source.json
RUN git init -q /src \
  && git -C /src fetch -q --depth 1 "$(node -p "require('/tmp/docs-source.json').repository")" "$(node -p "const p = require('/tmp/docs-source.json'); p.docgenRef || p.ref")" \
  && git -C /src checkout -q FETCH_HEAD
WORKDIR /src
# docgen copies the contributing guide into how-to/, and says nothing when that
# folder is missing, so it is made first and the guide is checked for after.
RUN corepack enable && yarn install --immutable && yarn build \
  && mkdir -p /generated/how-to \
  && DRUXT_DOCS_REF="$(git -C /src rev-parse HEAD)" node packages/docgen/bin/druxt-docgen.js --destination /generated \
  && test -s /generated/how-to/contributing.md

# The authored markdown the generated pages sit beside, at `ref`. druxt.js no
# longer carries it, so it stays at the last commit that did.
FROM amazeeio/node:16-builder@sha256:4dd9a540c732a011258fec4ef1465bda8641c91c77939ca9e494c53a2ff7ef1c AS docs
COPY docs-source.json /tmp/docs-source.json
RUN git init -q /src \
  && git -C /src fetch -q --depth 1 "$(node -p "require('/tmp/docs-source.json').repository")" "$(node -p "require('/tmp/docs-source.json').ref")" \
  && git -C /src checkout -q FETCH_HEAD

# Only what the install reads, so a code change reuses the installed
# dependencies. storybook.dockerfile repeats these stages to share them.
FROM amazeeio/node:16-builder@sha256:4dd9a540c732a011258fec4ef1465bda8641c91c77939ca9e494c53a2ff7ef1c AS manifests
COPY nuxt /nuxt
RUN mkdir /manifests && cd /nuxt \
  && cp package.json yarn.lock .yarnrc.yml /manifests/ \
  && for dir in .yarn/patches .yarn/plugins .yarn/releases patches vendor; do \
    if [ -d "$dir" ]; then mkdir -p "/manifests/$(dirname "$dir")" && cp -R "$dir" "/manifests/$dir"; fi; \
  done

# Node 24 from here on: the app is installed for, built on and served by it.
# The stages above only fetch and generate, and druxt.js builds on Node 16.
FROM uselagoon/node-24-builder:26.10.0@sha256:c4eb5e17f8950c553fd28c2f06886d201d4962e64a17249aa6f3f04a6af4899f AS deps
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY --from=manifests /manifests /app
RUN corepack enable && yarn install --immutable

# Dependencies first, as a layer of their own that a code change leaves as it
# was. Owned by Lagoon's runtime user, so the build at start can write to /app.
FROM uselagoon/node-24:26.10.0@sha256:0c3cc28bd7eebc7b9d44182e80812270ae1dcf0fbbf0f40547f34f1275f997ec
COPY --from=deps --chown=10000:0 /app /app
COPY --chown=10000:0 nuxt /app
# nuxt.config.js reads the docgen commit from the file beside the nuxt tree.
COPY --chown=10000:0 docs-source.json /docs-source.json
COPY --from=docs --chown=10000:0 /src/docs/nuxt/content /app/content
COPY --from=api --chown=10000:0 /generated /app/content
# The version the badge names: druxt at the commit the API reference is
# generated from.
COPY --from=api --chown=10000:0 /src/packages/druxt/package.json /app/.pinned-druxt.json
ENV HOST=0.0.0.0 PORT=3000 DRUXT_BASE_URL=http://nginx:8080 DOCS_SNAPSHOT_DIR=/app/.snapshots
EXPOSE 3000
CMD ["node", "server/start.js"]
