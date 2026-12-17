# APEX - the game and its API in one container (server/server.js), built from the repo root:
#   docker build -f server/Dockerfile -t apex .
# Only what the game and api/ need goes in (the .dockerignore at the root lets nothing else into the build).
FROM node:24-alpine AS build
WORKDIR /app
COPY index.html impressum.html datenschutz.html credits.html style.css three.min.js CREDITS.md robots.txt sitemap.xml og.jpg favicon.ico favicon.svg favicon-96.png favicon-192.png apple-touch-icon.png about.html kesselberg.html oberjoch.html pages.css ./
COPY img ./img
COPY assets/tracks ./assets/tracks
COPY assets/*.js ./assets/
COPY tracks ./tracks
COPY js ./js
COPY api ./api
COPY server ./server
# the ~33 MB of game files compressed once here (brotli 11, gzip 9), not per visitor
RUN node server/precompress.js /app /app/.precompressed

FROM node:24-alpine
ENV NODE_ENV=production APEX_ROOT=/app APEX_PRECOMPRESSED=/app/.precompressed APEX_HOST=0.0.0.0 APEX_PORT=8080
WORKDIR /app
COPY --from=build /app /app
USER node
EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD wget -qO- http://127.0.0.1:8080/healthz >/dev/null || exit 1
CMD ["node", "server/server.js"]
