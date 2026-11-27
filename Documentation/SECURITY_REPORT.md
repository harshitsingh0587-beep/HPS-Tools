# HPS Tools — Security Architecture & Audit Report

This document summarizes the security model, safeguards, vulnerability checks, and remaining deployment recommendations across HPS Tools (`server.ts`, `netlify/functions/api.ts`, and `src/`).

---

## 1. Threat Model & Trust Boundaries

1. **Client-Side Utility Boundary (22 Tools)**:
   - All math, text, image, passport, background-color, and document conversion operations run locally inside the user's browser sandbox. User documents and photographs never leave the client device for conversion.
2. **Backend API Boundary (`server.ts` & `netlify/functions/api.ts`)**:
   - Handles account registration, login, session verification, password recovery, feedback submission, owner admin endpoints, and server-side Gemini AI chat.
   - Untrusted entry points include JSON request bodies (`POST /api/auth/*`, `/api/admin/*`, `/api/feedback`, `/api/user/work`, `/api/ai/chat`), query parameters (`/api/auth/verify-reset-token?token=...`), Bearer headers, and client file uploads (`image/*`, `.pdf`, `.docx`, `.pptx`).

---

## 2. Verified Security Controls

| Control Area | Implementation Details | Primary Files |
| :--- | :--- | :--- |
| **Owner Admin Isolation** | Removed Admin links from public Header/Footer; protected `/api/admin/*` and `/api/download/*` behind `requireAdminRole`. Zero hardcoded default passwords exist in source code or documentation. | `src/components/layout/Header.tsx`, `Footer.tsx`, `server.ts`, `netlify/functions/api.ts`, `Documentation/SETUP_GUIDE.md` |
| **First-Run Admin Setup / Env Seeding** | Admin account is initialized only from `process.env.ADMIN_EMAIL` / `process.env.ADMIN_PASSWORD` or claimed once via `POST /api/admin/claim` when unconfigured (`403` once claimed). | `server.ts`, `netlify/functions/api.ts`, `src/pages/AdminDashboardPage.tsx` |
| **Password Hashing** | Every password is salted with `crypto.randomBytes(16)` and hashed via `crypto.scryptSync(password, salt, 64)` with constant-time comparison (`crypto.timingSafeEqual`). | `server.ts`, `netlify/functions/api.ts` |
| **Session Tokens & Client Storage** | Tokens are signed using `HMAC-SHA256` (`SESSION_SECRET` env or secure runtime `crypto.randomBytes(32)`) with 7-day expiry. Client stores bearer tokens strictly in memory (`inMemoryAuthToken`), scrubbing legacy `localStorage` tokens and blocking admin UI access without a live token. | `server.ts`, `netlify/functions/api.ts`, `src/services/auth/authService.ts` |
| **Least-Privilege Registration** | `POST /api/auth/register` hardcodes `role: 'user'` regardless of any fields passed in the JSON payload. | `server.ts`, `netlify/functions/api.ts` |
| **Forgot / Reset Password Hardening** | Generates `crypto.randomBytes(32)` tokens with 1-hour expiry, single-use invalidation on consumption, rate limiting (`5` requests / `15 min`), enumeration-safe `200 OK` responses, and `escapeHtml()` output encoding inside SMTP email templates. | `server.ts`, `netlify/functions/api.ts`, `src/pages/ResetPasswordPage.tsx` |
| **API Rate Limiting** | Sliding window IP/path rate limits enforced on login (`5–8/min`), registration (`10/min`), admin claim (`5/min`), forgot/reset password (`5/15 min`), feedback (`10/min`), and AI chat (`20/min`). | `server.ts`, `netlify/functions/api.ts` |
| **Public ZIP & Fake Review Removal** | Public website source ZIP buttons/links removed from UI and protected server routes against anonymous access (`401/403` + `404` without private archive). Fake testimonial/star widgets removed; feedback reflects genuine `/api/feedback` records only. | `src/App.tsx`, `Footer.tsx`, `server.ts`, `FeedbackModal.tsx` |
| **API Key Isolation** | `GEMINI_API_KEY`, `SESSION_SECRET`, `ADMIN_PASSWORD`, and `SMTP_PASS` are read exclusively on the server (`process.env`) and never exposed to Vite `VITE_*` browser bundles. | `server.ts`, `.env.example` |
| **Upload Validation** | Frontend tools enforce file-type MIME/extension checks, zero-byte rejection, size caps (20MB image tools / 50MB converters), and browser `Image` decode error handlers with ObjectURL cleanup. | `ImageBackgroundChangerTool.tsx`, `PassportPhotoTool.tsx`, `ImageResizerTool.tsx`, `DocumentConverterWorkspace.tsx` |
| **Safe JSON Parsing on Netlify** | `requestApiJson()` verifies `Content-Type` and leading HTML tokens before `JSON.parse()` and routes via `netlify.toml` `/api/*` → `/.netlify/functions/api/:splat` to prevent HTML-as-JSON parse crashes. | `src/services/auth/authService.ts`, `netlify.toml`, `public/_redirects` |

---

## 3. Dependency Audit Note (`bun audit`)

Running `bun audit` against `bun.lock` reported two transitive advisories in `pptxgenjs > image-size@1.2.1` affecting JXL, HEIF, and ICNS parsers. Because HPS Tools invokes `pptxgenjs` strictly inside the user's browser on image/document assets explicitly opened by that user (and never runs `image-size` in Express or Netlify Functions over third-party uploads), there is zero server-side denial-of-service exposure. Future dependency upgrades should monitor upstream `pptxgenjs` releases updating `image-size`.

---

## 4. Production Deployment Security Checklist

1. Set a strong 32+ character `SESSION_SECRET` in Netlify / server environment variables so sessions persist reliably across serverless cold starts.
2. Configure `ADMIN_EMAIL` and a strong `ADMIN_PASSWORD` in environment variables prior to launch.
3. Configure `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`, `SMTP_USER`, and a 16-character Google App Password (`SMTP_PASS`) to activate live forgot-password email delivery.
4. Keep `GEMINI_API_KEY` solely in server environment variables (`server.ts`).
