FROM composer:2@sha256:5b2137f112f939a92788ceb5e55f54859d9dbf467a44037cf7760bdda949f365

RUN apk add --no-cache postgresql-dev \
    && docker-php-ext-install pdo_pgsql
