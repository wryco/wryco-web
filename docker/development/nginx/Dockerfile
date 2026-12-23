# syntax=docker/dockerfile:1
FROM nginx:bookworm

RUN apt-get update && \
    apt-get upgrade -y && \
    apt-get install -y --no-install-recommends imagemagick && \
    rm -rf /var/lib/apt/lists/*

RUN rm -f /etc/nginx/conf.d/default.conf

RUN mkdir -p /etc/nginx/ssl

RUN --mount=type=bind,source=wryco-ssl.conf.local,target=/tmp/wryco-ssl.conf \
    openssl req -x509 -nodes -days 365 -newkey rsa:4096 \
    -keyout /etc/nginx/ssl/wryco.key \
    -out /etc/nginx/ssl/wryco.crt \
    -config /tmp/wryco-ssl.conf
