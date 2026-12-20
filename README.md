# Koza 4.6 (development branch)

Koza is a research and learning workspace with a browser UI and an optional Node.js research backend.

## Runtime boundaries

- GitHub Pages serves only the static frontend. It cannot run background agents or persist server-side tasks.
- The Node.js backend runs the research worker and persists shared Koza state, the indexed task queue, and agent run history in a transactional SQLite database (WAL + FULL synchronous writes). A one-time migration reads the previous JSON state file when present.
- Set `KOZA_DATA_DIR` to a **persistent mounted volume** on the backend host. Ephemeral container filesystems do not provide restart durability.
- The backend is designed for one active worker process per SQLite data directory. Do not run multiple replicas against the same SQLite database file.
- The backend API requires `KOZA_API_TOKEN` outside local development. Configure exact allowed browser origins in `KOZA_ALLOWED_ORIGINS`.
- `/api/health` reports backend status only; task and research routes require a Bearer token.
- No paid model provider is activated by default. An optional OpenAI-compatible model adapter can be enabled only by explicitly setting its endpoint, model name, and API key on the backend host. If configured, it generates a clearly labelled, source-linked draft; it does not promote claims to verified facts. Provider pricing must be reviewed before enabling it.

## Backend setup

Requires Node.js 22.13 or newer (uses the built-in `node:sqlite` module; no external database service or paid database is required).

1. Install Node.js 22 or newer.
2. Copy `.env.example` to `.env` and set a long random `KOZA_API_TOKEN`.
3. Configure `KOZA_ALLOWED_ORIGINS` with the exact frontend origin.
4. Mount persistent storage and set `KOZA_DATA_DIR` to that mount.
5. Run `npm install`, `npm run lint`, `npm run test`, `npm run build`, then `npm start`.

Never commit `.env`, API tokens, or user memory data.

## Development

```bash
npm install
npm run dev
```

## CI

GitHub Actions runs type checking, deterministic engine tests, backend persistence tests, and a production build. The Pages deployment workflow remains restricted to `main`; the Koza 4.6 branch is not published automatically.
