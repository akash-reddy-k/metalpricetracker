# MetalPrices.Online

Real-time precious metals spot prices (Gold, Silver, Platinum, Palladium) with live duty-inclusive cost calculations for 13 countries, plus an automated weekly market-news article.

**Live site**: [metalprices.online](https://metalprices.online)

---

## Project Structure

```
metalpricetracker/
  backend/          Node.js/Hono API server
  frontend/         React/Vite SPA + static SEO pages
  deployment/       Deployment docs
  .github/          CI/CD workflows
```

---

## Local Development

The backend and frontend are independent packages. Run them in two separate terminals.

### Terminal 1 — Backend (port 3000)

```bash
cd backend
npm install
npm run dev      # hot reload on file changes
# or: npm start  # no hot reload (same as production)
```

The API is now available at `http://localhost:3000`. Test it:

```bash
curl http://localhost:3000/health
curl http://localhost:3000/snapshot
```

### Terminal 2 — Frontend (port 5173)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. The frontend defaults to `http://localhost:3000` for the backend when `VITE_HONO_SERVER_URL` is not set, so no extra config is needed locally.

### Optional — set a custom backend URL

Create `frontend/.env.local`:

```env
VITE_HONO_SERVER_URL=http://localhost:3000
```

---

## Available Scripts

### Backend (`cd backend`)

| Command | Description |
|---|---|
| `npm run dev` | Start with hot reload (development) |
| `npm start` | Start without hot reload (production-like) |
| `npx tsc -p tsconfig.json --noEmit` | Typecheck |

### Frontend (`cd frontend`)

| Command | Description |
|---|---|
| `npm run dev` | Start Vite dev server |
| `npm run build` | Production build + generate SEO pages |
| `npm run lint` | ESLint |
| `npm run format` | Prettier (write) |
| `npm run format:check` | Prettier (check only) |
| `npm run preview` | Preview production build locally |
| `npm run generate-news` | Generate the weekly news article (see [Weekly News Generator](#weekly-news-generator)) |

---

## Production Deployment

| | Platform | Deploys when |
|---|---|---|
| **Frontend** | Cloudflare Pages | GitHub release published |
| **Backend** | Render | GitHub release published |

Both deploy from the same release tag via a single workflow (`.github/workflows/deploy.yml`).
Render auto-deploy must be **disabled** — deploys only via the release workflow.

**Backend** (Render settings):
- Root directory: `backend`
- Build command: `npm ci`
- Start command: `npm start`

**Frontend** (Cloudflare Pages settings):
- Root directory: `frontend`
- Build command: `npm ci && npm run build`
- Build output: `dist`

### Required GitHub secrets (repo → Settings → Secrets → Actions)

| Secret | Description |
|---|---|
| `CLOUDFLARE_API_TOKEN` | CF API token with Pages:Edit permission |
| `CLOUDFLARE_ACCOUNT_ID` | Cloudflare account ID |
| `VITE_HONO_SERVER_URL` | Backend URL e.g. `https://api.metalprices.online` |
| `RENDER_DEPLOY_HOOK` | Render deploy hook URL (Settings → Deploy Hook) |
| `GEMINI_API_KEY` | _(Optional)_ Google AI Studio key for the [weekly news generator](#weekly-news-generator); falls back to a template if unset |

### Required environment variables

**Render** (backend):
- `TOKEN_SECRET` — random HMAC secret for `X-Token` verification (`openssl rand -hex 32`)
- `ALLOWED_ORIGINS` — comma-separated CORS origins (required in production for browser access, e.g. `https://metalprices.online,https://www.metalprices.online` or `https://*.metalpricetracker.pages.dev`; unset in production blocks cross-origin browser requests)

**Cloudflare Pages** (frontend):
- `VITE_HONO_SERVER_URL` — e.g. `https://api.metalprices.online`
- `VITE_GOOGLE_TAG_ID` — Google Analytics tag (optional)

---

## Weekly News Generator

An automated pipeline publishes a plain-English precious-metals market recap once a week without using GitHub Actions minutes. Articles are served at `/news` and `/news/:date/:slug` on the live site.

**How it works (Render + Cloudflare Worker Cron)**

1. A lightweight Cloudflare Worker (`workers/news-cron/`) fires every Sunday at 00:30 UTC (`30 0 * * 0`) and sends an authenticated `POST` to `/jobs/weekly-news` on the Render backend.
2. The Render backend pulls live metal prices plus the macro drivers that move them — US Dollar Index (DXY), US 10-year Treasury yield, WTI crude — from TradingView, fetches the previous article from GitHub to compute week-over-week moves, and asks Google Gemini to write the article (falling back to a deterministic template if Gemini is unavailable).
3. Render commits `frontend/src/data/news/<timestamp>.json` (pruning older files beyond the latest 52) onto a `news/weekly-<timestamp>` branch via the GitHub REST API, opens a PR, waits for Cloudflare Pages checks, and merges it with the GitHub App bypass token (`NEWS_BOT_APP_ID` / `NEWS_BOT_PRIVATE_KEY` or `GITHUB_TOKEN`). Cloudflare Pages then rebuilds and deploys the static SEO pages.

**Configuration**

On **Render** (backend environment variables):

| Name | Required | Description |
|---|---|---|
| `NEWS_CRON_SECRET` | Yes | Shared Bearer secret checked by `POST /jobs/weekly-news` |
| `NEWS_BOT_APP_ID` + `NEWS_BOT_PRIVATE_KEY` | Yes *(or `GITHUB_TOKEN`)* | GitHub App on the `main` ruleset bypass list |
| `GEMINI_API_KEY` | _(Optional)_ | Google AI Studio key (free tier); template fallback is used if unset |
| `GEMINI_MODEL` | _(Optional)_ | Override Gemini model (default: `gemini-3.8-flash`) |
| `NEWS_AUTO_CATCHUP` | _(Optional)_ | Set `true` to also auto-generate if `main` has no article newer than 7 days |

On **Cloudflare Workers** (`cd workers/news-cron`):

```bash
npx wrangler secret put NEWS_CRON_SECRET   # same secret as Render
npx wrangler deploy
```

Run locally (writes a new file under `frontend/src/data/news/`):

```bash
cd frontend
GEMINI_API_KEY=... npm run generate-news   # omit the key to use the template fallback
```

---

## API Endpoints

Base URL: `https://api.metalprices.online`

| Endpoint | Description |
|---|---|
| `GET /health` | Server health + uptime info |
| `GET /snapshot` | Latest quotes snapshot |
| `GET /live-quotes` | SSE stream — push updates every 30s |
| `GET /history?symbol=TVC:GOLD&range=30d` | OHLC bar history |
| `GET /india-rates` | India-specific purity/duty breakdown |
| `GET /tickers` | Allowlisted ticker list |
