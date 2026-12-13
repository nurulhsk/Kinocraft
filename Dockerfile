FROM node:24-bookworm-slim
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
WORKDIR /app
RUN apt-get update && apt-get install -y --no-install-recommends ffmpeg ca-certificates tini && rm -rf /var/lib/apt/lists/*
COPY package.json package-lock.json ./
RUN npm ci && npx --no-install playwright install --with-deps chromium && chmod -R a+rX /ms-playwright
COPY --chown=node:node . .
RUN npm run build && mkdir -p /home/node/.kinocraft && chown -R node:node /home/node/.kinocraft
ENV NODE_ENV=production PORT=8080
USER node
EXPOSE 8080
ENTRYPOINT ["/usr/bin/tini","--"]
CMD ["node","cloud/start-private.mjs"]
