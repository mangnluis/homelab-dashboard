# Build context = racine du repo (voir docker-compose.yml)
FROM node:22-alpine AS build
WORKDIR /front
COPY front/package*.json ./
RUN npm install
COPY front/ ./
RUN npm run build

FROM caddy:2-alpine
COPY caddy/Caddyfile /etc/caddy/Caddyfile
COPY --from=build /front/dist /srv
