# HPS Tools — Hosting & Production Deployment Guide

HPS Tools runs all **22 utility tools** directly inside the visitor's browser, keeping compute costs near zero while using lightweight server endpoints (`server.ts` or `netlify/functions/api.ts`) for optional accounts, password recovery, feedback submissions, owner admin controls, and AI Assistant requests.

---

## 1. Deploying to Netlify (Recommended Serverless + CDN Setup)

HPS Tools is preconfigured for Netlify via `netlify.toml`, `public/_redirects`, and `netlify/functions/api.ts`.

### Build & Redirect Configuration (`netlify.toml`)
```toml
[build]
  publish = "dist"
  command = "npm run build"

[functions]
  directory = "netlify/functions"
  node_bundler = "esbuild"

[[redirects]]
  from = "/api/*"
  to = "/.netlify/functions/api/:splat"
  status = 200

[[redirects]]
  from = "/*"
  to = "/index.html"
  status = 200
```

Because `/api/*` appears **before** `/*` in both `netlify.toml` and `public/_redirects`, API calls such as `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/forgot-password`, and `POST /api/feedback` resolve to `/.netlify/functions/api` and always return valid JSON rather than `index.html`. As an additional defense layer, `src/services/auth/authService.ts` inspects `Content-Type` and leading HTML tags before parsing JSON and falls back to `/.netlify/functions/api/*` automatically if static rewrites ever return HTML.

### Required & Recommended Netlify Environment Variables
In **Netlify Dashboard → Site configuration → Environment variables**, set:

| Variable | Required? | Purpose |
| :--- | :--- | :--- |
| `SESSION_SECRET` | **Recommended** | Random 32+ char string used to sign HMAC-SHA256 bearer tokens across serverless invocations. |
| `ADMIN_EMAIL` | **Recommended** | Owner login email address for `/admin` (e.g., `admin@hpstools.com`). |
| `ADMIN_PASSWORD` | **Recommended** | Strong owner password for `/admin` (`>= 8` chars; if unset, first-time `/admin` claim creates it in memory). |
| `SMTP_HOST` | For Forgot Password | `smtp.gmail.com` for Gmail SMTP delivery. |
| `SMTP_PORT` | For Forgot Password | `587` (STARTTLS) or `465` (`SMTP_SECURE="true"`). |
| `SMTP_USER` | For Forgot Password | Gmail address sending reset links. |
| `SMTP_PASS` | For Forgot Password | 16-character Google App Password (with 2FA enabled on the Gmail account). |
| `SMTP_FROM` | Optional | Display sender name/address (`HPS Tools Security <your-gmail@gmail.com>`). |
| `GEMINI_API_KEY` | Optional (Node server) | Enables server-side Gemini responses on `server.ts` (`/api/ai/chat`). |

### Continuous Deployment via GitHub
1. Push your repository to GitHub (`git push origin main`).
2. In Netlify, choose **Add new site → Import an existing project → GitHub**.
3. Confirm build command `npm run build` and publish directory `dist`.
4. Add the environment variables above and trigger a deploy.

> **Persistence Note for Netlify Functions:** `netlify/functions/api.ts` persists users, feedback, and site config to `/tmp/hps_store.json` across warm container invocations. Setting `ADMIN_EMAIL`, `ADMIN_PASSWORD`, and `SESSION_SECRET` in Netlify Environment Variables guarantees consistent owner login behavior across cold starts.

---

## 2. Full-Stack Node.js / VPS / Cloud Run Deployment

To run the unified Express application (`server.ts`) directly on Node.js:

1. Compile the Vite frontend into `dist/`:
   ```bash
   npm run build
   ```
2. Set production environment variables (`NODE_ENV=production`, `SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SMTP_*`, `GEMINI_API_KEY`).
3. Start the Node server on port `3000`:
   ```bash
   npm start
   ```
   When `NODE_ENV=production`, `server.ts` serves static assets from `dist/` and handles all `/api/*` endpoints in one process.

---

## 3. Static CDN Previews (Vercel / Cloudflare Pages / GitHub Pages)

Client-only tools run on any static CDN host (`npm run build`, output `dist/`). Note that static hosts without Netlify Functions or `server.ts` will not have backend `/api/*` execution unless API rewrites are mapped to a serverless backend.
