FROM node:24-slim

ENV NODE_ENV production
ENV TZ Asia/Shanghai
# 镜像里不带 Chrome，运行时用 PUPPETEER_WS_ENDPOINT 连接 browserless
ENV PUPPETEER_SKIP_DOWNLOAD true

WORKDIR /app
RUN npm install -g pnpm@10.28.2

# 先装依赖，改代码时可以复用这一层缓存
COPY package.json pnpm-lock.yaml ./
RUN pnpm install --frozen-lockfile --prod

COPY . ./

EXPOSE 8001
CMD ["npm", "start"]
