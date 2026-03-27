# Multiplayer Tic‑Tac‑Toe (Nakama)

Server-authoritative multiplayer Tic‑Tac‑Toe built on Nakama (TypeScript runtime) with a responsive web client.

## Local development

### Prereqs
- Docker + Docker Compose
- Node.js (for the web client)

### Start backend (Nakama + Postgres)
Build the Nakama runtime module first:
```bash
cd backend/nakama/runtime
npm install
npm run build
cd ../../..
```

```bash
docker compose up --build
```

This starts:
- Nakama at `http://localhost:7350` (HTTP) and `ws://localhost:7350/ws` (realtime)
- Postgres for Nakama storage

### Start frontend
```bash
cd frontend
npm install
npm run dev
```

Open the printed local URL and use two browser windows (or incognito) to test multiplayer.

## Architecture
- **Authoritative game state** lives in a Nakama match handler.
- Clients submit moves; the server validates turn order + legality before applying.
- Server broadcasts game state to all match participants after each valid move.

## Backend API (Nakama runtime)
- **RPC** `ttt_create_private_match` → creates a private room and returns match id
- **RPC** `ttt_list_matches` → lists active public matches
- **RPC** `ttt_join_match` → joins an existing match by match id
- **Matchmaking** `ttt_matchmake` → add to matchmaker, paired into a new match

## Deployment
See `DEPLOYMENT.md`.

