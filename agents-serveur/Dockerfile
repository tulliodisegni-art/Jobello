# Navigateur Chromium + Node, image officielle Playwright (même version que package.json)
FROM mcr.microsoft.com/playwright:v1.63.0-noble
WORKDIR /app
COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY src ./src
COPY outils ./outils
ENV NODE_ENV=production PORT=8080
USER pwuser
CMD ["node", "src/index.mjs"]
