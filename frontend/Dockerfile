# syntax=docker/dockerfile:1
# Compila SvelteKit con adapter-node y lo sirve con Node. El servidor reenvía /api al
# backend (src/hooks.server.ts), así que no hace falta nginx ni Caddy.

FROM node:24-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci --no-audit --no-fund
COPY . .
RUN npm run check && npm run build && npm prune --omit=dev

FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production PORT=3000
COPY --from=build /app/build ./build
COPY --from=build /app/package.json ./
USER node
EXPOSE 3000
CMD ["node", "build"]
