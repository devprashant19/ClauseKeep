FROM node:22-bookworm-slim
WORKDIR /service
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-fund --no-audit && npm cache clean --force
COPY server.js engine.js indexer.js live.js bench.js ./
COPY public/ ./public/
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node","server.js"]
