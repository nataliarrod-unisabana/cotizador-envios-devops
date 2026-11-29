FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# Solo dependencias de producción, instaladas desde el lockfile
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts && npm cache clean --force

COPY src ./src

USER node
EXPOSE 8080
CMD ["node", "src/server.js"]
