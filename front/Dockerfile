# Build context = racine du repo (voir docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /front
# package-lock.json commité + npm ci : build reproductible (mêmes versions à chaque fois)
COPY front/package.json front/package-lock.json ./
RUN npm ci --no-audit --no-fund
COPY front/ ./
RUN npm run build

FROM caddy:2-alpine
COPY caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /front/dist /srv
