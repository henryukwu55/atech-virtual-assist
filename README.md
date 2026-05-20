# Atech Virtual Assistant

A Node.js/Express backend with Supabase PostgreSQL, admin dashboard, access code system, and Anam AI integration.

---

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Configure environment
cp .env.local .env.local   # edit with your values

# 3. Test database connection
npm run test-supabase

# 4. Set up database schema + admin user
npm run setup-supabase

# 5. Start dev server
npm run dev
# → http://localhost:3000/admin
```

---

## Environment Variables (.env.local)

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | Full Supabase connection URI |
| `ADMIN_EMAIL` | Yes | Admin login email |
| `ADMIN_PASSWORD` | Yes | Admin login password |
| `JWT_SECRET` | Yes | 64-char random hex string |
| `ANAM_API_KEY` | Yes | From app.anam.ai |
| `PORT` | No | Defaults to 3000 |
| `SESSION_TIMEOUT_HOURS` | No | Defaults to 24 |

Generate JWT_SECRET:
```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

---

## API Reference

### Auth
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/auth/login` | — | Login with email/password |
| POST | `/api/auth/logout` | Admin | Invalidate session |
| GET | `/api/auth/me` | Admin | Get current admin |

### Access Codes
| Method | Path | Auth | Description |
|---|---|---|---|
| POST | `/api/codes/generate` | Admin | Generate an access code |
| GET | `/api/codes` | Admin | List all codes |
| POST | `/api/codes/validate` | Public | Validate + start user session |
| POST | `/api/codes/end-session` | Public | End a user session |

### Analytics
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/analytics/summary` | Admin | Dashboard totals + daily stats |
| GET | `/api/analytics/events` | Admin | Event log (filterable) |
| GET | `/api/analytics/code-performance` | Admin | Code usage stats |
| POST | `/api/analytics/voice` | Public | Log a voice interaction |

### Anam AI
| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/api/anam/token` | — | Get short-lived Anam session token |

---

## Frontend Integration (User-facing App)

```js
// 1. Validate access code
const { session_token, duration_seconds } = await fetch('/api/codes/validate', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ code: 'AT-XXXXX' }),
}).then(r => r.json());

// 2. Get Anam session token
const { session_token: anamToken } = await fetch('/api/anam/token').then(r => r.json());

// 3. Start Anam AI session
import { createClient } from '@anam-ai/js-sdk';
const client = createClient(anamToken);
await client.streamToVideoAndAudioElements(videoEl, audioEl);

// 4. End session on disconnect
await fetch('/api/codes/end-session', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ session_token, duration_used: secondsUsed, ended_reason: 'completed' }),
});
```

---

## Project Structure

```
atech-virtual-assist/
├── server.js                  # Express app entry point
├── package.json
├── .env.local                 # Secrets (never commit)
├── .gitignore
├── test-supabase.js           # DB connection tester
│
├── api/
│   └── db.js                  # PostgreSQL pool (Supabase)
│
├── middleware/
│   └── auth.js                # JWT verify middleware
│
├── routes/
│   ├── auth.js                # Login / logout / me
│   ├── codes.js               # Access code CRUD
│   ├── analytics.js           # Analytics endpoints
│   └── anam.js                # Anam AI token proxy
│
├── scripts/
│   ├── init-db.sql            # Full Supabase schema
│   ├── setup-supabase.js      # Schema + admin seeder
│   └── init-admin.js          # Standalone admin reset
│
└── public/
    └── admin/
        ├── index.html         # Admin SPA
        ├── css/
        │   └── style.css
        └── js/
            └── app.js
```

---

## Deploying to Vercel

Add these in Vercel → Project → Settings → Environment Variables:

```
DATABASE_URL=...
ADMIN_EMAIL=...
ADMIN_PASSWORD=...
JWT_SECRET=...
ANAM_API_KEY=...
NODE_ENV=production
ALLOWED_ORIGIN=https://yourdomain.com
```

Add a `vercel.json`:
```json
{
  "version": 2,
  "builds": [{ "src": "server.js", "use": "@vercel/node" }],
  "routes": [{ "src": "/(.*)", "dest": "server.js" }]
}
```
