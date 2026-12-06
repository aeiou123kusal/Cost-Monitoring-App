FROM node:20-alpine AS web
WORKDIR /app/client
COPY client/package*.json ./
RUN npm install
COPY client ./
RUN npm run build

FROM node:20-alpine
WORKDIR /app/server
COPY server/package*.json ./
RUN npm install --omit=dev
COPY server ./
COPY --from=web /app/client/dist /app/client/dist
ENV NODE_ENV=production
ENV DATA_DIR=/data
ENV COOKIE_SECURE=1
CMD ["node", "boot.js"]
