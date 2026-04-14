# Linq → iMessage bridge for your existing assistant

This service adds a **Linq Blue** ([Linq partner API v3](https://apidocs.linqapp.com)) messaging layer: inbound iMessages hit a webhook, your assistant produces text, and replies go back through Linq.

It is intentionally small:

- **Webhook + Linq client** are adapted from the MIT-licensed reference app [`linq-team/granola-agent`](https://github.com/linq-team/granola-agent) (same event parsing + send/read/typing patterns).
- **Your Pipedrive / Slack / Granola integrations stay in your existing assistant** by default: this repo forwards JSON to `ASSISTANT_WEBHOOK_URL` and returns the reply over iMessage.

## Web UI (works without Linq)

This repo ships a **very small** static chat UI at `/` that talks to your assistant through **`POST /api/chat`** (same `runAssistant` path as the Linq webhook).

- Open `http://localhost:3000/` after you start the server.
- Optional lock: set `UI_SHARED_SECRET` in `.env`, then open `http://localhost:3000/?key=<secret>` so the browser sends `x-ui-secret` automatically.

## Deploy to Railway (no local tunnel)

This repo includes a **`Dockerfile`** + **`railway.toml`** so Railway can build and run the service with a public URL.

1. Push this folder to a GitHub repo (or connect the folder via Railway’s GitHub integration).
2. **New Project → Deploy from GitHub** (or “Empty project” → connect repo).
3. Railway should pick the Dockerfile automatically (`railway.toml` sets `builder = "DOCKERFILE"`).
4. In the service **Settings → Networking**, enable **Public Networking** and copy the generated `https://…up.railway.app` domain.
5. In **Variables**, set at least:
   - `LINQ_API_TOKEN`
   - `LINQ_AGENT_BOT_NUMBERS` (example: `+18436701408`)
   - `ASSISTANT_WEBHOOK_URL` (and optional `ASSISTANT_WEBHOOK_SECRET`) **or** `ANTHROPIC_API_KEY` for the fallback chat
   - Optional: `UI_SHARED_SECRET` if you want the `/` web UI locked
6. Optional but recommended: set `PUBLIC_BASE_URL` to the same public origin (no trailing slash). If omitted, the app will try to infer `https://$RAILWAY_PUBLIC_DOMAIN` when Railway injects it.
7. In **Linq Blue**, set the webhook URL to: `https://<your-railway-domain>/webhook`

Health check: `GET /health` (also referenced in `railway.toml`).

## Quick start

1. Copy `.env.example` → `.env` and fill in values (you can paste `LINQ_API_TOKEN` when you have it).

2. Install and run:

```bash
cd linq-imessage-assistant
npm install
npm run dev
```

3. In a **second terminal**, expose `http://localhost:3000` with HTTPS (Linq needs a public webhook URL). Pick one:

**A — ngrok**

Install [ngrok](https://ngrok.com/download) (or `brew install ngrok/ngrok/ngrok`), then:

```bash
npm run tunnel:ngrok
```

**B — Cloudflare Quick Tunnel**

Install [cloudflared](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/) (or `brew install cloudflared`), then:

```bash
npm run tunnel:cloudflare
```

**C — localtunnel (npm only)**

```bash
npm install
npm run tunnel:lt
```

4. Copy the printed `https://…` origin into **`PUBLIC_BASE_URL`** in `.env` (no trailing slash), restart `npm run dev`, then set the Linq webhook to:

`https://<your-public-host>/webhook`

5. Text your **Linq Blue number** (`LINQ_AGENT_BOT_NUMBERS` must include that exact E.164).

## Wiring your existing assistant (recommended)

Set:

- `ASSISTANT_WEBHOOK_URL` — HTTP(S) endpoint **you already operate** that contains Pipedrive/Slack/Granola tool logic.

On each inbound iMessage, this bridge `POST`s JSON like:

```json
{
  "schema": "linq-bridge.v1",
  "event_type": "message.received",
  "chat_id": "…",
  "from": "+1…",
  "text": "user message",
  "message_id": "…",
  "images": [{ "url": "https://…", "mimeType": "image/jpeg" }],
  "audio": [{ "url": "https://…", "mimeType": "audio/…" }],
  "service": "iMessage"
}
```

Optional header:

- `Authorization: Bearer <ASSISTANT_WEBHOOK_SECRET>` (if `ASSISTANT_WEBHOOK_SECRET` is set)

Your service should return JSON **either**:

```json
{ "text": "single reply" }
```

**or**

```json
{ "messages": ["first bubble", "second bubble"] }
```

**or** (alias)

```json
{ "reply": "single reply" }
```

Multi-bubble UX: you can also return a single string containing `---` separators; this bridge splits those into sequential iMessages (same behavior as the reference Granola agent).

## Fallback mode (optional)

If `ASSISTANT_WEBHOOK_URL` is **not** set but `ANTHROPIC_API_KEY` **is**, the bridge runs a lightweight Claude chat (no Pipedrive/Slack/Granola tools). Useful for smoke-testing Linq before you connect your real stack.

## Environment variables

See `.env.example` for the full list. The important ones:

| Variable | Purpose |
|----------|---------|
| `LINQ_API_TOKEN` | Linq Blue partner bearer token |
| `LINQ_AGENT_BOT_NUMBERS` | Comma-separated bot numbers to accept |
| `ASSISTANT_WEBHOOK_URL` | Your existing assistant HTTP endpoint |
| `ASSISTANT_WEBHOOK_SECRET` | Optional Bearer token for outbound calls |
| `PUBLIC_BASE_URL` | Public base URL (ngrok) for logging / future callbacks |

## Notes

- **Render env vars**: this app resolves secrets through `src/env.ts` (trimmed `process.env`, optional [Render secret files](https://render.com/docs/configure-environment-variables#secret-files) at `/etc/secrets/<NAME>`). Boot logs include masked booleans: `LINQ_API_TOKEN`, `ANTHROPIC_API_KEY`, `ASSISTANT_WEBHOOK_URL`.
- **Security**: treat `LINQ_API_TOKEN` and any downstream secrets like production credentials; do not commit `.env`.
- **Reference clone**: a shallow clone of `granola-agent` may exist at `../granola-agent-reference` for diffing upstream changes; it is not required at runtime.

## License

The vendored Linq integration files follow the upstream **MIT** license (see `https://github.com/linq-team/granola-agent`).
