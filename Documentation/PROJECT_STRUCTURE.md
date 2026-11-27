# HPS Tools — Project Structure & Architecture Guide

Welcome to the technical architecture documentation for **HPS Tools** (`Simple Tools. One Place.`, built by Harshit / `harshit.hub`). This document explains how the codebase is organized across the frontend workspace, client-side utility engines, backend API server, Netlify serverless functions, and automated test suites.

---

## 1. Directory Tree Overview

```text
/
├── public/                       # Static public assets served as-is (icons, manifests, redirects)
│   ├── _redirects                # Netlify API proxy + SPA fallback rules (/api/* + /*)
│   ├── favicon.svg               # HPS browser favicon
│   └── manifest.json             # Progressive Web App (PWA) manifest
│
├── netlify/
│   └── functions/
│       └── api.ts                # Serverless Netlify Functions API handler (/api/* auth, reset, feedback, admin, ai)
│
├── Documentation/                # Technical documentation, audit reports & 24-chapter PDF report
│   ├── PROJECT_STRUCTURE.md      # Architectural layout and code organization (this file)
│   ├── SETUP_GUIDE.md            # Local setup, environment variables, and test scripts
│   ├── TOOL_GUIDE.md             # Catalog of all 22 tools and how to add new utilities
│   ├── DEPLOYMENT_GUIDE.md       # Netlify, Vercel, GitHub Pages, Cloudflare & Node deployment
│   ├── TESTING_REPORT.md         # Multi-viewport & end-to-end tool/API verification matrix
│   ├── SECURITY_REPORT.md        # Security architecture, threat mitigations & audit findings
│   ├── PROJECT_REPORT.md         # Full 24-chapter technical project report (Markdown)
│   └── HPS-Tools-Complete-Project-Report.pdf  # Formatted 24-chapter PDF project report
│
├── src/                          # Application source code
│   ├── components/               # Modular, reusable presentation UI components
│   │   ├── ai/                   # AiChatDrawer.tsx (Gemini + conversion assistant) & HelpDeskKnowledgeBase.tsx
│   │   ├── auth/                 # AuthModal.tsx (Sign In, Sign Up, Forgot Password, session menu)
│   │   ├── common/               # Core atomic elements (Icon, Logo, BrandWatermark)
│   │   ├── feedback/             # FeedbackModal.tsx (verified feedback submission backed by /api/feedback)
│   │   ├── layout/               # Header.tsx, Footer.tsx, WorkspaceShell.tsx, ThemeModal.tsx
│   │   └── user/                 # UserWorkspaceModal.tsx (personal saved workspace items)
│   │
│   ├── constants/                # Single sources of truth for static configurations
│   │   ├── toolsRegistry.ts      # Complete metadata and tags for all 22 tools
│   │   └── index.ts              # Central exports
│   │
│   ├── data/                     # Static structured datasets (category metadata, help guides)
│   ├── features/                 # Feature-scoped slices & domain helpers
│   ├── hooks/                    # Reusable React hooks
│   │
│   ├── pages/                    # Top-level route views
│   │   ├── HomePage.tsx          # Directory homepage with live search, category pills & 22 tool cards
│   │   ├── AboutPage.tsx         # Platform overview, processing architecture & hosting details
│   │   ├── PrivacyPolicyPage.tsx # Accurate client-side tool & server API privacy disclosure
│   │   ├── NotFoundPage.tsx      # 404 handler with quick tool navigation
│   │   ├── AdminDashboardPage.tsx # Owner-only admin portal (/admin — not linked in public nav/footer)
│   │   ├── ResetPasswordPage.tsx # Single-use password reset token verification & password update (/reset-password)
│   │   └── AppearanceSettingsPage.tsx # Theme customizer page (/settings/appearance)
│   │
│   ├── services/                 # Business logic, client conversion engines & API adapters
│   │   ├── admin/                # siteConfigService.ts
│   │   ├── auth/                 # authService.ts (memory-only bearer token, safe JSON parser, password strength)
│   │   ├── conversion/           # pdfService.ts, docxService.ts, pptxService.ts, imageService.ts
│   │   ├── feedback/             # feedbackService.ts
│   │   ├── file-conversion/      # Legacy path exports preserving module structure compatibility
│   │   └── image/                # backgroundRemovalService.ts, passportService.ts, resizerService.ts
│   │
│   ├── themes/                   # themeManager.ts & 6 visual theme presets + dark mode
│   │
│   ├── tools/                    # Dedicated workspace folders for all 22 tools
│   │   ├── calculator/           # Smart Calculator (/tools/calculator)
│   │   ├── password-generator/   # Secure Password Generator (/tools/password-generator)
│   │   ├── word-counter/         # Live Word & Text Counter (/tools/word-counter)
│   │   ├── unit-converter/       # Universal Unit Converter (/tools/unit-converter)
│   │   ├── dob-calculator/       # Date of Birth Calculator (/tools/dob-calculator)
│   │   ├── date-of-birth-calculator/ # Compatibility alias folder
│   │   ├── loan-calculator/      # Loan & Mortgage Calculator (/tools/loan-calculator)
│   │   ├── passport-photo-maker/ # Biometric Passport Photo Maker (/tools/passport-photo-maker)
│   │   ├── image-resizer/        # Precision Image Resizer (/tools/image-resizer)
│   │   ├── image-background-changer/ # Image Background Colour Changer (/tools/image-background-changer)
│   │   ├── convert-all/          # Convert All Hub (/tools/convert-all) & DocumentConverterWorkspace.tsx
│   │   ├── pdf-to-image/         # PDF to Image Extractor (/tools/pdf-to-image)
│   │   ├── image-to-pdf/         # Image to PDF Converter (/tools/image-to-pdf)
│   │   ├── pdf-to-word/          # PDF to Word (DOCX) (/tools/pdf-to-word)
│   │   ├── word-to-pdf/          # Word (DOCX) to PDF (/tools/word-to-pdf)
│   │   ├── word-to-image/        # Word (DOCX) to Image (/tools/word-to-image)
│   │   ├── image-to-word/        # Image to Word (DOCX) (/tools/image-to-word)
│   │   ├── pdf-to-powerpoint/    # PDF to PowerPoint (PPTX) (/tools/pdf-to-powerpoint)
│   │   ├── powerpoint-to-pdf/    # PowerPoint (PPTX) to PDF (/tools/powerpoint-to-pdf)
│   │   ├── image-to-powerpoint/  # Image to PowerPoint (PPTX) (/tools/image-to-powerpoint)
│   │   ├── powerpoint-to-image/  # PowerPoint (PPTX) to Image (/tools/powerpoint-to-image)
│   │   ├── jpg-to-png/           # JPG to PNG Converter (/tools/jpg-to-png)
│   │   └── png-to-jpg/           # PNG to JPG Converter (/tools/png-to-jpg)
│   │
│   ├── types/                    # TypeScript interfaces, unions, and data shapes
│   ├── utils/                    # Pure deterministic logic (calculator, loan, dob, text, password, converter)
│   ├── App.tsx                   # Client-side SPA router and global modal/drawer state coordinator
│   ├── index.css                 # Tailwind CSS v4 directives and CSS custom properties
│   └── main.tsx                  # React 19 DOM entry point
│
├── tests/                        # Automated Node.js test runner suites (tsx --test)
│   ├── unit/                     # Core utility, security, conversion XML & API safety tests
│   ├── tools/                    # 22-tool catalog & Help Desk knowledge base checks
│   └── integration/              # Express/Netlify handler, auth/RBAC, forgot-password & filesystem integrity tests
│
├── server.ts                     # Express full-stack server & Vite dev middleware (/api/* + SPA fallback)
├── netlify.toml                  # Netlify build settings, function bundler config & redirects
├── vite.config.ts                # Vite build and dev server configuration
├── tsconfig.json                 # TypeScript strict compiler configuration
├── .env.example                  # Documented server environment variable template (no real secrets)
└── package.json                  # Runtime dependencies, build scripts, and npm scripts
```

---

## 2. Key Architectural Principles

### 1. Client-Side Tool Execution & Honest Server Boundaries
All **22 utility tools** — calculators, password generation, text counting, unit conversion, passport photo framing, image resizing, background color replacement, and PDF/Word/PowerPoint/Image conversions — run **100% locally in the user's browser** using JavaScript, HTML5 Canvas, Web Crypto API, `pdfjs-dist`, `jspdf`, `pdf-lib`, `docx`, `jszip`, and `pptxgenjs`. Files opened inside tools stay on the user's device. Optional platform capabilities (user registration/login, forgot-password email delivery, user feedback submission, owner admin controls, and AI Assistant chat messages) communicate with server `/api/*` endpoints (`server.ts` locally / `netlify/functions/api.ts` on Netlify).

### 2. Modular Workspaces & Shared Conversion Pipeline
Every tool renders inside `WorkspaceShell` (`src/components/layout/WorkspaceShell.tsx`) for consistent breadcrumbs, descriptions, mobile responsiveness, and related-tool navigation. The 12 dedicated document/image converters share `DocumentConverterWorkspace.tsx` + `converterConfigs.ts` to enforce uniform 50MB file validation, progress indicators, multi-file blob URL revocation, and accessible download actions.

### 3. Dual Runtime API Parity (`server.ts` & `netlify/functions/api.ts`)
During local development and standalone Node deployment, `server.ts` handles `/api/*` routes alongside Vite middleware (`npm run dev`). In Netlify serverless production, `netlify.toml` and `public/_redirects` route `/api/*` to `/.netlify/functions/api/:splat`, while `src/services/auth/authService.ts` inspects `Content-Type` and HTML markers before `JSON.parse()` so static HTML fallback responses never cause `Unexpected token '<'` errors.

### 4. Multi-Layer CSS Variable Theming
Visual customization uses CSS custom properties (`--hps-primary`, `--hps-accent`, `--hps-bg`, `--hps-surface`, `--hps-text`, `--hps-border`) managed by `src/themes/themeManager.ts`, enabling instant switching across 6 presets and Light/Dark modes.
