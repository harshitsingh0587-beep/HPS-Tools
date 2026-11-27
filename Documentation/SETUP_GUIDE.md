# HPS Tools — Local Setup & Development Guide

This guide walks through setting up, configuring, testing, and running **HPS Tools** locally using Node.js and Express + Vite.

---

## 1. Prerequisites

- **Node.js**: v20.0.0 or higher (v22+ LTS recommended)
- **Package Manager**: `npm` (v9+) or `bun`
- **Modern Browser**: Chrome, Edge, Safari, or Firefox supporting HTML5 Canvas, Web Crypto API, and ES2022 modules

---

## 2. Quickstart Installation

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables:
   Copy `.env.example` to `.env` and populate only the server secrets you need (never commit `.env` to version control):
   ```bash
   cp .env.example .env
   ```

3. Launch the development server (`Express` + `Vite` middleware on port `3000`):
   ```bash
   npm run dev
   ```

4. Open in your browser:
   ```text
   http://localhost:3000
   ```

---

## 3. Available NPM Scripts

| Command | Action | Description |
| :--- | :--- | :--- |
| `npm run dev` | Launch Dev Server | Starts `server.ts` with Vite SPA middleware on port `3000`. |
| `npm start` | Start Server | Runs `tsx server.ts` (serves static `dist/` when `NODE_ENV=production`). |
| `npm run build` | Production Build | Bundles optimized frontend assets and worker bundles into `dist/`. |
| `npm run preview` | Preview Build | Serves the compiled `dist/` directory locally via Vite preview. |
| `npm test` | Run Test Suite | Executes all 28 automated unit & integration tests under `tests/**/*.test.ts`. |
| `npm run lint` | Type Check | Runs strict TypeScript validation across the repository via `tsc --noEmit`. |
| `npm run clean` | Clean Build | Removes the `dist/` build directory. |

---

## 4. Environment Variables (Server-Side Only)

All credentials live strictly in server environment variables (or hosting Secrets UI) and are never bundled into frontend JavaScript:

```bash
# Gemini API key used by server.ts (/api/ai/chat)
GEMINI_API_KEY=""

# Public base URL for the hosted application
APP_URL=""

# Secret used to sign HMAC-SHA256 bearer session tokens (32+ random characters recommended)
SESSION_SECRET=""

# Optional pre-seeded Owner Administrator credentials for /admin
# If ADMIN_PASSWORD is omitted, visit /admin once on startup to complete one-time owner claim setup.
ADMIN_EMAIL="admin@hpstools.com"
ADMIN_PASSWORD=""

# Gmail SMTP configuration for real Forgot Password / Reset Password emails
# Generate a Google Account App Password at: https://myaccount.google.com/apppasswords
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="587"
SMTP_SECURE="false"
SMTP_USER="your-gmail-address@gmail.com"
SMTP_PASS="your-16-char-gmail-app-password"
SMTP_FROM="HPS Tools Security <your-gmail-address@gmail.com>"
```

> **Owner Admin Access Note:** No default password is ever shipped in source code. Configure `ADMIN_EMAIL` and `ADMIN_PASSWORD` in your environment variables before deployment, or visit `/admin` directly in your browser to run the one-time owner setup flow when unconfigured.

---

## 5. Running Automated Tests

Execute the automated test suite and pure utility verification suite:

```bash
npm test && npx tsx --test src/utils/tools.test.ts
```

Verified summary output:
```text
# tests 28 (tests/**/*.test.ts: App structure, 22-tool registry, Help Desk, Background Colour presets,
#           DOCX/PPTX XML parsers, Netlify API auth/RBAC/forgot-password, Safe JSON HTML detection,
#           scrypt & security hygiene checks)
# pass 28
# fail 0

# tests 6  (src/utils/tools.test.ts: Calculator, Loan, DOB, Password, Word Counter, Unit Converter)
# pass 6
# fail 0
```
