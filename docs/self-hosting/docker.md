# Deploy Essy Data with Docker

Essy runs in one container, with SQLite (nothing to set up) or PostgreSQL. There's no ready-made image to download yet:
Docker builds it from this repository, which takes a few minutes the first time.

You need [Docker](https://docs.docker.com/get-docker/) with Compose, and git.

## Start it

```bash
git clone https://github.com/arnabbagxd/essy.git && cd essy
docker compose up -d --build
```

Open `http://localhost:3000` and create your account. The first account is the admin.

Before you put it on the internet, make a file named `.env` in the same folder, then run `docker compose up -d` again:

```bash
cp .env.example .env    # then set PUBLIC_URL and ESSY_SECRET
```

- `PUBLIC_URL` is the address people open Essy at, such as `https://analytics.example.com`.
- `ESSY_SECRET` locks the keys you save in Essy. Make one with `openssl rand -hex 32`.

Put quotes around a value with `#` or spaces in it, such as a password.

## Without Compose

```bash
docker build -t essy .
docker run -d --name essy --restart unless-stopped \
  -p 3000:3000 \
  -v essy-data:/data \
  -e PUBLIC_URL=https://analytics.example.com \
  -e ESSY_SECRET=your-long-random-value \
  essy
```

Everything (SQLite database, generated secrets, geolocation database) lives in the `/data` volume — back it up. An `ESSY_SECRET` you set yourself (with `-e` or in `.env`) isn't in the volume: keep it with your backups and pass the same value when you recreate the container, or the stored payment-provider credentials can't be decrypted.

## PostgreSQL

For a busy website, use PostgreSQL ([`docker-compose.postgres.yml`](../../docker-compose.postgres.yml)):

```bash
docker compose -f docker-compose.postgres.yml up -d --build
```

Set `POSTGRES_PASSWORD` in `.env` before the first start.

To use an existing PostgreSQL server (Neon, Supabase, RDS…), set `DATABASE_URL=postgres://user:password@host:5432/db?sslmode=require` (or `sslmode=verify-full` to also verify the server certificate, see [configuration](configuration.md)).

## Email

To send invitations, email alerts and digests, set either `RESEND_API_KEY` or your SMTP server in `.env` (both compose
files pass these variables to the container), or with `-e` on `docker run`:

```bash
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_USER=essy@example.com
SMTP_PASSWORD=app-password
ESSY_EMAIL_FROM='Essy <essy@example.com>'
```

See [Email](configuration.md#email) for how TLS and logins work. The container's startup log says which service
sends emails.

## HTTPS with a reverse proxy

Run Essy behind a TLS-terminating proxy. With [Caddy](https://caddyserver.com) (automatic HTTPS):

```caddy
analytics.example.com {
  reverse_proxy localhost:3000
}
```

With Nginx:

```nginx
server {
  server_name analytics.example.com;
  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

On a port other than 80 or 443 (say `https://analytics.example.com:8443`), set `PUBLIC_URL` to that address, port
included. nginx's `$host` leaves the port out, and the dashboard refuses to save anything from an address that is
neither the forwarded host nor `PUBLIC_URL` ("Cross-origin request blocked").

Essy reads the visitor IP from `X-Forwarded-For` (set `TRUST_PROXY=false` if the container is exposed directly to the internet without a proxy). Behind Cloudflare's proxy, the `CF-Connecting-IP` and `CF-IPCountry` headers are used automatically. Login rate limits use the connection's address, or, when the connection comes from a private or loopback address (a proxy on the same host or Docker network), the address that proxy appends (the last `X-Forwarded-For` entry). If untrusted clients can also reach the container from the same private network, set `TRUST_PROXY` to the address your proxy connects from (for example `TRUST_PROXY=172.18.0.1`, or a CIDR such as `10.0.0.0/24`; separate several with commas) so only that proxy is trusted. If another proxy such as Cloudflare sits in front of Nginx, set up Nginx's `realip` module so that address is the visitor's.

## Geolocation

On first start the container downloads the free [DB-IP Lite](https://db-ip.com/db/lite.php) city database (~130 MB) into `/data` and refreshes it monthly. To use MaxMind GeoLite2 instead, mount the `.mmdb` file and set `GEOIP_DB=/data/GeoLite2-City.mmdb`. Disable with `GEOIP_AUTO_DOWNLOAD=false`.

## Updating

```bash
git pull
docker compose up -d --build
```

Make a [backup](upgrading.md#backups) first. With PostgreSQL, add `-f docker-compose.postgres.yml` after `docker compose`.

Migrations run automatically at startup.

## Health check

`GET /api/health` returns `{"ok":true}`. The image defines a Docker `HEALTHCHECK`.
