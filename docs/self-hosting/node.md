# Run Essy Data with Node.js

Requirements: **Node.js 22.13+** (Essy uses the built-in `node:sqlite` module, so there are no native dependencies to compile) and git.

## Install

```bash
git clone https://github.com/arnabbagxd/essy.git && cd essy
npm install
npm run build
cp .env.example .env          # set PUBLIC_URL and ESSY_SECRET
npm start                     # reads .env, listens on PORT (default 3000)
```

By default data is stored in `./data/essy.db` (SQLite). For PostgreSQL set `DATABASE_URL=postgres://user:password@host:5432/essy`.

## Keep it running

### systemd

```ini
# /etc/systemd/system/essy.service
[Unit]
Description=Essy analytics
After=network.target

[Service]
WorkingDirectory=/opt/essy
ExecStart=/usr/bin/node --env-file=/opt/essy/.env dist/server/node.js
Restart=always
User=essy

[Install]
WantedBy=multi-user.target
```

```bash
sudo systemctl enable --now essy
```

### pm2

```bash
pm2 start "npm start" --name essy && pm2 save
```

Put a reverse proxy with HTTPS in front (see [docker.md](docker.md#https-with-a-reverse-proxy)).

## Updating

```bash
git pull
npm install
npm run build     # then restart Essy
```
