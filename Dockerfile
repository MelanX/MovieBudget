# Build React + compile server.ts -> dist/server.js
FROM node:20-alpine AS build
WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci

COPY . .
RUN npm run build
RUN npm run server:build

# Runtime image
FROM node:20-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production

# Defaults (override in docker-compose.yml)
ENV PORT=3000
ENV DATA_DIR=/data
ENV BUILD_DIR=/app/build
ENV DEFAULT_NEW_DELTA=10
ENV DEFAULT_REWATCH_DELTA=5
ENV DEFAULT_MONTHLY_DELTA=15
ENV DEFAULT_CURRENCY=EUR

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

COPY --from=build /app/build ./build
COPY --from=build /app/dist ./dist

VOLUME ["/data"]
EXPOSE 3000

CMD ["node", "dist/server.js"]
