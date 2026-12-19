FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci

COPY . .
RUN npm run build

ENV NODE_ENV=production
EXPOSE 8080

# 监听平台注入的 PORT（默认 8080）；vite preview 同时承载 /api/* 中间件与 SPA 回退
CMD ["sh", "-c", "node scripts/prepare-feed-art.mjs && exec ./node_modules/.bin/vite preview --host 0.0.0.0 --port ${PORT:-8080}"]
