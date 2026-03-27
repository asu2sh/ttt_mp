# Deployment

This project is designed to deploy Nakama + Postgres together, and the frontend separately.

## Option A: Docker host (DigitalOcean / AWS EC2 / GCP Compute)

### 1) Provision a VM
- Install Docker + Docker Compose.
- Open inbound ports:
  - `7350/tcp` (Nakama HTTP)
  - `7351/tcp` (Nakama gRPC; optional)
  - `7349/tcp` (Nakama console; optional, protect behind VPN)

### 2) Configure environment
On the server, copy this repo and edit `docker-compose.yml` secrets:
- `nakama` runtime key
- postgres password

### 3) Run
```bash
docker compose up --build -d
```

### 4) Put behind TLS (recommended)
Run a reverse proxy (Caddy / Nginx) in front of port 7350 and terminate TLS.

## Option B: Render/Fly/etc.
Most PaaS products support deploying a Docker image + managed Postgres. The simplest approach is:
- Use managed Postgres
- Deploy Nakama container with env pointing at Postgres
- Mount/ship your `data/modules` runtime code into the container (or bake a custom image)

## Frontend deployment
The frontend is a static build.

```bash
cd frontend
npm ci
npm run build
```

Deploy `frontend/dist` to Netlify/Vercel/Cloudflare Pages/S3.

Set `VITE_NAKAMA_HOST` / `VITE_NAKAMA_SSL` in the hosting provider env vars.

