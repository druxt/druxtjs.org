# Storybook for the site's components and Druxt's, beside the app. It starts
# once Drupal answers, since Druxt writes its stories from the backend's
# displays, menus and views.

# The same stages as nuxt.dockerfile, so this image reuses its install.
FROM amazeeio/node:16-builder@sha256:4dd9a540c732a011258fec4ef1465bda8641c91c77939ca9e494c53a2ff7ef1c AS manifests
COPY nuxt /nuxt
RUN mkdir /manifests && cd /nuxt \
  && cp package.json yarn.lock .yarnrc.yml /manifests/ \
  && for dir in .yarn/patches .yarn/plugins .yarn/releases patches vendor; do \
    if [ -d "$dir" ]; then mkdir -p "/manifests/$(dirname "$dir")" && cp -R "$dir" "/manifests/$dir"; fi; \
  done

# The site's Node from here on, as in nuxt.dockerfile: Storybook loads the
# site's Nuxt configuration, and its server middleware with it.
FROM uselagoon/node-24-builder:26.10.0@sha256:c4eb5e17f8950c553fd28c2f06886d201d4962e64a17249aa6f3f04a6af4899f AS deps
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
COPY --from=manifests /manifests /app
RUN corepack enable && yarn install --immutable

# Dependencies first, then the app, owned by Lagoon's runtime user, as in
# nuxt.dockerfile.
FROM uselagoon/node-24:26.10.0@sha256:0c3cc28bd7eebc7b9d44182e80812270ae1dcf0fbbf0f40547f34f1275f997ec
COPY --from=deps --chown=10000:0 /app /app
COPY --chown=10000:0 nuxt /app
RUN mkdir -p /app/content && chown 10000:0 /app/content
ENV HOST=0.0.0.0 PORT=3000 DRUXT_BASE_URL=http://nginx:8080
EXPOSE 3000
CMD ["node", "server/storybook.js"]
