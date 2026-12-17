# Образ Playwright уже содержит Node.js и Chromium нужной версии (для рендера PNG)
FROM mcr.microsoft.com/playwright:v1.66.0-noble
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
RUN mkdir -p /data && chown -R pwuser /data
ENV DATA_DIR=/data PORT=3000
USER pwuser
EXPOSE 3000
HEALTHCHECK --interval=60s --timeout=5s CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "server.js"]
