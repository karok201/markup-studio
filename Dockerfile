FROM oven/bun:1.4.5-alpine

WORKDIR /app

ENV NODE_ENV=production \
    HOME=/tmp

COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --production

COPY src ./src
COPY assets ./assets

ENV HOST=0.0.0.0 \
    PORT=18770 \
    DATA_DIR=/app/data/docs

EXPOSE 18770

CMD ["bun", "run", "src/index.ts"]
