# Stages: build the static site from site/ (template + content), unit-test the server, serve with a small Node server (server/, no deps).
# Contract (CLAUDE.md): port 8080, GET /healthz, GET /version.txt (= APP_VERSION), non-root USER.

# --- 1) Build: node + cwebp (WebP image variants) ---
FROM node:20-alpine AS build
RUN apk add --no-cache libwebp-tools
WORKDIR /app
COPY site/ site/
COPY server/products.json server/products.json
RUN node site/vorlagen/beratung/build.js site/kunden/gruppe42/gruppe42.json \
 && cp -r site/vorlagen/beratung/dist /out \
 && cp -r site/kunden/gruppe42/static/. /out/

# --- 2) Test: server unit tests (pipeline runs this stage; it is not in the final image) ---
FROM node:20-alpine AS test
WORKDIR /app
COPY server/ server/
COPY site/ site/
RUN node --test site/lib/testwaechter.test.js site/lib/struktur.test.js site/lib/testseite.test.js site/lib/einpflegen.test.js server/server.test.js server/umbau.test.js server/version1.test.js server/startseite.test.js server/products.test.js server/checkout.test.js server/webhook.test.js server/orders.test.js server/inhalte.test.js server/seiten.test.js server/passkey.test.js server/editor-sitzung.test.js server/editor-api.test.js server/entwuerfe.test.js server/oauth.test.js server/mcp.test.js site/vorlagen/beratung/src/js/antreiber.test.js site/vorlagen/beratung/src/js/editor-kern.test.js site/vorlagen/beratung/src/js/editor-api.test.js site/vorlagen/beratung/src/js/editor-passkey.test.js

# --- 3) Serve: Node server for static files and later /api/* ---
FROM node:20-alpine
ARG APP_VERSION=dev
ENV NODE_ENV=production APP_VERSION=$APP_VERSION STATIC_ROOT=/app/html
WORKDIR /app
COPY server/server.js server/alte-links.js server/products.js server/products.json server/checkout.js server/webhook.js server/orders.js server/inhalte.js server/seiten.js server/passkey.js server/editor-sitzung.js server/editor-einladung.js server/datei-sperre.js server/editor-http.js server/editor-api.js server/editor-export.js server/entwuerfe.js server/oauth.js server/mcp.js server/editor-zugriffe.js server/
COPY site/lib/testwaechter.js site/lib/testseite.js site/lib/
COPY site/kunden/gruppe42/gruppe42.json /app/inhalte/gruppe42.json
COPY site/kunden/gruppe42/tests/ /app/inhalte/tests/
COPY --from=build /out/ /app/html/
# New homepage at / (static files); /version1/ and /entwurf/ redirect. Previous site: branch entwurf-alte-website.
# Back to the construction page: copy site/kunden/gruppe42/umbau/ (index.html, teilen.png, robots.txt, sitemap.xml)
# to /app/umbau, set UMBAU_ROOT=/app/umbau and VERSION1_ROOT=/app/startseite, remove STARTSEITE_ROOT.
COPY site/kunden/gruppe42/version1/ /app/startseite/
ENV STARTSEITE_ROOT=/app/startseite
# /data is the volume for orders.jsonl (compose mounts it; the root fs is read-only)
RUN mkdir /data && chown node:node /data
USER node
EXPOSE 8080
CMD ["node", "server/server.js"]
