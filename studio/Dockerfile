FROM node:22-bookworm-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg librsvg2-bin fonts-noto-cjk \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY server.mjs index.html ./
EXPOSE 4173
CMD ["node", "server.mjs"]

