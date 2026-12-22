FROM node:24-bookworm-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html vite.config.ts tsconfig.json ./
COPY src ./src
COPY server ./server
COPY tests ./tests
COPY public ./public
RUN npm test && npm run build -- --base=/christmas-cougar/ && npm run build:server

FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/dist-server/index.js ./dist-server/index.js
USER node
EXPOSE 80
CMD ["node", "dist-server/index.js"]
