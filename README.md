# Cadence

A minimalist habit tracker with streaks (plus freeze/skip days), a GitHub-style contribution heatmap, focus timer, analytics, multi-format exports, and passwordless sign-in & daily reminders through a Telegram bot.

> **Transparency note:** This project was vibe-coded in Google AI Studio Build — built iteratively by prompting an AI coding assistant, testing, breaking things, debugging, and shipping. I directed the product decisions, pivoted auth/notifications from email to Telegram mid-build, configured the bot and hosting, and tested the live flows; the AI wrote most of the code.

---

## Features

- **Daily Check-In Workspace** — Track boolean (done/not done) and quantity-based habits with categories, custom colors, time-of-day grouping, and a 7-day quick strip.
- **Streaks with Freeze/Skip Days** — Current and longest streaks, milestones, and skip days that preserve your streak when life happens.
- **GitHub-Style Contribution Heatmap** — Interactive emerald activity grid (90 / 180 / 365 days) with a day inspector drawer and daily notes.
- **Focus Timer & Analytics** — Built-in timer modal plus completion rate breakdowns and trend views.
- **Habit Library & Keyboard Shortcuts** — Create, edit, reorder, archive, and check off habits quickly.
- **Dark & Light Themes** — Built with Tailwind CSS v4.
- **Multi-Format Export & Import** — JSON backups, Summary CSV, Daily Logs CSV, Markdown reports, `.ics` calendar export, and print/PDF styling.
- **Local Preview Mode** — Works immediately in the browser via `localStorage` before signing in, with one-click import into your Telegram account once connected.
- **Telegram Bot Sign-In & Reminders** — Passwordless deep-link login (`/start login_<code>`) and scheduled reminders with inline **Mark Done**, **Snooze 15m**, and **Skip Day** buttons.

---

## Telegram Bot Integration

The bot integration lives directly in `server.ts` and uses plain `fetch` calls to the official Telegram Bot HTTP API — **no** grammY or Telegraf dependency.

### Bot Commands

| Command | Description |
| :--- | :--- |
| `/start` | Links your Telegram account to Cadence (or completes one-time browser login when opened via deep link). |
| `/today` | Lists today's scheduled habits with quick inline **Done** buttons. |
| `/streaks` | Shows active streaks sorted from longest to shortest. |
| `/help` | Displays the command reference. |

### Webhook vs. Polling Behavior

- **Production (`NODE_ENV=production` with a public HTTPS `APP_URL`):** Automatically registers `POST /api/telegram/webhook` with Telegram on startup, protected by the `x-telegram-bot-api-secret-token` header.
- **Local / Preview:** Checks `getWebhookInfo` first. If a webhook is already active on a published app, the dev server steps aside instead of deleting or stealing updates. If no webhook is set, it falls back to long polling.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, Lucide Icons
- **Backend:** Express 4, Node.js (runs `server.ts` directly in Node 22+ for production, `tsx server.ts` in dev)
- **Bot:** Direct Telegram Bot HTTP API (`fetch`)
- **Storage:**
  - Signed out: browser `localStorage`
  - Signed in: atomic JSON file store on disk (`data/cadence-store.json` by default, configurable via `DATA_DIR`)

---

## Getting Started

### Prerequisites

- Node.js 22+ (required for running `node server.ts` directly in production)
- A Telegram bot created via [`@BotFather`](https://t.me/BotFather) (`/newbot`)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure environment variables

Copy `.env.example` to `.env` (or configure secrets in your hosting platform):

```env
APP_URL=http://localhost:3000

TELEGRAM_BOT_TOKEN=your_bot_token_from_botfather
TELEGRAM_BOT_USERNAME=your_bot_username_without_at

# Optional: recommended for production webhook header verification
TELEGRAM_WEBHOOK_SECRET=

# Optional: bearer secret protecting POST /api/cron/reminders
CRON_SECRET=

# Optional: custom directory for server-side JSON storage (defaults to ./data)
DATA_DIR=
```

> Do not commit real tokens or secrets to Git. `TELEGRAM_WEBHOOK_SECRET` is automatically derived via HMAC if omitted, though setting an explicit random secret is recommended.

### 3. Run in development

```bash
npm run dev
```

The server listens on `http://localhost:3000` with Vite middleware mounted inside Express.

### 4. Build & run in production

```bash
npm run build
NODE_ENV=production npm start
```

Type-check at any time with:

```bash
npm run lint
```

---

## Project Structure

```text
├── server.ts                  # Express API, session auth, JSON store, Telegram bot & scheduler
├── index.html                 # App entry point
├── .env.example               # Environment variable template
└── src/
    ├── App.tsx                # Main layout, navigation, KPIs, heatmap & shortcuts
    ├── types.ts               # Shared TypeScript interfaces & defaults
    ├── index.css              # Tailwind v4 theme & print styles
    ├── hooks/
    │   └── useHabitStore.ts   # Dual-mode store (API when signed in, localStorage otherwise)
    ├── lib/
    │   ├── api.ts             # Fetch wrapper with CSRF header
    │   ├── dates.ts           # Date & calendar helpers
    │   ├── streaks.ts         # Streak & completion rate calculations
    │   ├── exportUtils.ts     # JSON, CSV, Markdown & ICS exporters
    │   ├── sampleData.ts      # Default local preview dataset
    │   └── sound.ts           # Optional soft chime helper
    └── components/            # Heatmap, rows, drawers, modals, analytics, reminders & auth
```

---

## API Overview

- `GET /api/config` — Public bot configuration & transport mode (`polling`, `webhook`, `webhook-remote`, `unconfigured`)
- `POST /api/auth/telegram/start` — Creates a 15-minute one-time deep-link login challenge
- `GET /api/auth/telegram/poll/:code` — Polls login verification and sets an `HttpOnly` session cookie
- `POST /api/auth/telegram/widget` — Optional Telegram Login Widget HMAC verification
- `GET /api/auth/me` / `POST /api/auth/logout` — Session lookup and sign-out
- `GET /api/data` / CRUD routes for habits, logs, settings, import, and clear (authenticated)
- `POST /api/telegram/webhook` — Telegram webhook receiver (secret-token verified)
- `POST /api/telegram/test` — Sends a live test reminder to your Telegram chat (authenticated)
- `POST /api/telegram/setup-webhook` — Manually registers the HTTPS webhook for `APP_URL` (authenticated)
- `POST /api/cron/reminders` — Protected trigger (`Authorization: Bearer $CRON_SECRET`) for external schedulers

---

## Honest Limitations & Quirks

- **Flat-file persistence:** Signed-in data is stored in `data/cadence-store.json`. On ephemeral containers (like default Cloud Run instances without a mounted volume), data can be lost when a revision restarts or scales down. Swap the store layer for Postgres or Firestore if you want durable multi-instance persistence.
- **In-process reminder loop:** Reminders check every 30 seconds while the server is running. If your host sleeps or scales to zero, pair `POST /api/cron/reminders` with an external scheduler (Cloud Scheduler, cron-job.org, etc.) using `CRON_SECRET`.
- **Single-repo leftovers:** Earlier in the build, Firebase/Firestore config files (`firebase-applet-config.json`, `firebase-blueprint.json`, `firestore.rules`, `src/lib/firebase.ts`) were generated before pivoting to Telegram + Express storage. They are currently unused by the active app.
- **No automated test suite yet:** Verification so far has been TypeScript type-checking (`tsc --noEmit`), Vite builds, smoke checks, and manual testing.

---

## License

Use, modify, or fork freely. If you deploy your own copy, bring your own bot token and secrets.
