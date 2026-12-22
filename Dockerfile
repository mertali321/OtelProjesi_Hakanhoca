FROM node:26-bookworm-slim

ENV NODE_ENV=production
WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
RUN mkdir -p /app/logs && chown -R node:node /app/logs
USER node

EXPOSE 3000
CMD ["node", "src/server.js"]
