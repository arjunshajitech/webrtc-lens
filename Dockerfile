# ---------- Stage 1: build the extension zips and the site ----------
FROM node:24-alpine AS build
WORKDIR /app

# Package files first, so dependencies are only reinstalled when they change.
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY extension/package.json extension/
COPY site/package.json site/
RUN npm ci --ignore-scripts --no-audit --no-fund

COPY shared shared
COPY extension extension
COPY site site
RUN npm run build

# ---------- Stage 2: serve only the built files ----------
FROM nginxinc/nginx-unprivileged:stable-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/site/dist /usr/share/nginx/html
RUN nginx -t

EXPOSE 8080
HEALTHCHECK --interval=30s --timeout=3s CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
