# HPS Tools — Complete Project Report (24 Chapters)

**Project Title:** HPS Tools — Simple Tools. One Place.  
**Creator / Brand:** Harshit (`harshit.hub`)  
**Total Registered Utilities:** 22 Production Tools  
**Architecture:** React 19 + TypeScript + Tailwind CSS v4 SPA Frontend, Express + Vite Local/Node Backend, and Netlify Serverless Functions

---

## Chapter 1: Project Title and Introduction

**HPS Tools** (*"Simple Tools. One Place."*) is a comprehensive, privacy-conscious web utility suite bringing 22 everyday calculators, financial planners, biometric photo editors, background colour editors, and document/image converters into a single unified interface. Unlike ad-heavy single-purpose converter sites that upload sensitive personal documents to third-party servers, HPS Tools performs all 22 core utility operations locally inside the user's browser while reserving lightweight server APIs strictly for optional user accounts, password recovery, feedback collection, owner administration, and AI assistant queries.

---

## Chapter 2: Project Overview and Objectives

The primary objectives governing the engineering, security hardening, and UI/UX refinement of HPS Tools are:
1. **Unified Workspace:** Provide 22 reliable, zero-clutter tools reachable within two clicks from the homepage search bar, category filters, or navigation drawer.
2. **Client-Side File Privacy:** Process images, PDFs, Microsoft Word (`.docx`) files, and PowerPoint (`.pptx`) presentations strictly inside browser memory via HTML5 Canvas and JavaScript document engines.
3. **Responsive Accessibility:** Deliver a compact, touch-friendly layout with zero horizontal overflow across mobile phones (`390×844`), tablets (`768×1024`), and desktop monitors (`1440×900`).
4. **Defense-in-Depth Security:** Enforce cryptographic password hashing (`scrypt`), signed bearer tokens (`HMAC-SHA256`), memory-only token retention on clients, rate limiting, owner-only `/admin` authorization, and safe HTML/JSON parsing.
5. **Dual Deployment Readiness:** Support seamless execution both on Express + Vite (`server.ts`) and on Netlify CDN + Serverless Functions (`netlify/functions/api.ts`).

---

## Chapter 3: Purpose and Main Features

- **22 Integrated Utilities:** Calculators, password generator, word counter, unit converter, DOB calculator, loan/mortgage planner, biometric passport photo maker, precision image resizer, image background colour changer, and 13 document/image converter tools (`Convert All` hub + 12 dedicated converters).
- **AI Assistant & Help Desk Drawer:** Floating/header AI assistant powered server-side by `@google/genai` (with deterministic smart offline fallback), paired with a structured interactive **Help Desk** knowledge base (`HelpDeskKnowledgeBase.tsx`).
- **Dynamic Appearance System:** Six color presets plus Light/Dark themes applied instantaneously via CSS custom properties (`--hps-*`).
- **Optional Personal Workspace & Accounts:** Registered users can save calculations/notes, recover passwords securely via email reset tokens, and submit real product feedback.
- **Private Owner Admin Portal (`/admin`):** Unlinked from public navigation/footer menus and gated behind server-side role verification for reviewing user feedback and publishing optional announcement banners.

---

## Chapter 4: Technologies and Programming Languages Used

- **TypeScript (`^7.0.2`)**: End-to-end static typing across React components, pure calculation algorithms, browser conversion services, Express backend, and Netlify serverless handlers.
- **TSX / JSX (`React ^19.0.1`)**: Declarative component rendering and state management.
- **HTML5 & CSS3 (Tailwind CSS `^4.3.3`)**: Responsive layout grids, CSS custom property theming, Canvas 2D pixel processing, and File/Blob APIs.
- **Node.js (`v22+ LTS`) & Express (`^4.21.2`)**: Backend REST API server, cryptographic utilities (`node:crypto`), SMTP mailing (`nodemailer`), and production static asset hosting.

---

## Chapter 5: Frontend Technologies and Frameworks

- **React 19 + React DOM (`^19.0.1`)**: SPA state management using lightweight history pushState routing (`src/App.tsx`) and modular workspace shells (`WorkspaceShell.tsx`).
- **Vite (`^8.3.0`) + `@vitejs/plugin-react` (`^6.1.1`)**: Fast bundling, optimized ESM worker emission (`pdf.worker.min.mjs`), and middleware integration during development.
- **Tailwind CSS v4 (`^4.3.3` + `@tailwindcss/vite`)**: Utility-first responsive styling with mobile-first breakpoints (`sm:`, `md:`, `lg:`).
- **Lucide React (`^0.546.0`)** & **Motion (`^12.23.24`)**: Crisp vector iconography wrapped via `src/components/common/Icon.tsx` and smooth UI transitions.

---

## Chapter 6: Backend Technologies and Architecture

HPS Tools maintains feature-identical API parity across two deployment runtimes:
1. **`server.ts` (Express + Vite)**: Serves `/api/*` REST routes, mounts Vite dev middleware when `NODE_ENV !== 'production'` (`DISABLE_HMR=true` supported), and serves static `dist/` in Node production on port `3000`.
2. **`netlify/functions/api.ts`**: Serverless Lambda-compatible handler targeted automatically by Netlify `/api/*` redirects (`netlify.toml` and `public/_redirects`). Uses `cors` origin allowlisting, safe JSON body parsing, per-IP rate limiting, and `/tmp/hps_store.json` warm-container persistence.

---

## Chapter 7: Database and Data Storage

- **Tool Processing Data:** Ephemeral in-browser memory (`Blob`, `ImageData`, `ArrayBuffer`). Never written to server databases.
- **Backend Application State:**
  - `server.ts`: In-memory JavaScript `Map` and array stores (`users`, `resetTokens`, `feedbackList`, `userWorkList`, `siteConfig`) seeded cleanly from environment variables on startup.
  - `netlify/functions/api.ts`: Persisted across warm serverless container runs in `/tmp/hps_store.json`.
- **Client Preference Storage:** `localStorage` stores non-sensitive UI preferences (selected theme, non-admin display profile, saved local work cache). Bearer session tokens are held exclusively in volatile JavaScript memory (`inMemoryAuthToken` in `src/services/auth/authService.ts`).

---

## Chapter 8: APIs, Libraries and External Packages

| Package | Version | Role |
| :--- | :--- | :--- |
| `@google/genai` | `^2.4.0` | Server-side Gemini AI model integration (`POST /api/ai/chat`) |
| `pdfjs-dist` | `^6.5.438` | Client-side PDF parsing, text extraction & canvas rasterization |
| `jspdf` | `^4.2.1` | PDF creation for Image-to-PDF, Word-to-PDF, PPTX-to-PDF & Passport sheets |
| `pdf-lib` | `^1.17.1` | Low-level PDF structure support |
| `docx` | `^9.14.0` | OpenXML `.docx` document compilation (PDF-to-Word, Image-to-Word) |
| `pptxgenjs` | `^4.0.1` | 16:9 PowerPoint `.pptx` generation (Image-to-PPTX, PDF-to-PPTX) |
| `jszip` | `^3.10.2` | In-browser decompression of `.docx` and `.pptx` ZIP XML archives |
| `nodemailer` | `^10.3.1` | Server-side Gmail SMTP email transport for Forgot Password links |
| `express` | `^4.21.2` | Node HTTP API server |
| `dotenv` | `^17.2.3` | Environment variable loading |

---

## Chapter 9: Authentication and User Registration System

User registration (`POST /api/auth/register`) validates email format, enforces 6–128 character password bounds, normalizes email addresses, rejects duplicate registrations with HTTP `409`, hashes passwords with a unique 16-byte random salt (`crypto.scryptSync(..., 64)`), hardcodes `role: 'user'`, and returns HTTP `201` JSON containing a signed 7-day `HMAC-SHA256` bearer token.

On the client, `src/services/auth/authService.ts` implements `requestApiJson()` which inspects `Content-Type` and leading `<!DOCTYPE`/`<html` prefixes before invoking `JSON.parse()`, preventing the classic static-hosting `"Unexpected token '<', '<!DOCTYPE ...' is not valid JSON"` crash and falling back to `/.netlify/functions/api/*` when needed.

---

## Chapter 10: Login, Logout and Forgot Password System

- **Login (`POST /api/auth/login`):** Rate-limited (`5–8/min` per IP), validates credentials via constant-time `crypto.timingSafeEqual`, and returns user metadata plus signed token.
- **Logout (`signOutUser()` & `AuthModal.handleSignOut()`):** Clears in-memory `inMemoryAuthToken` and resets `AuthModal` state (`viewMode = 'signin'`, clears password/errors) so reopening the modal immediately displays Sign In and the **Forgot Password?** link.
- **Forgot Password (`POST /api/auth/forgot-password`):** Located directly below the Sign In password input. Rate-limited (`5` requests / `15 min`), returns an enumeration-safe `200 OK` message without leaking account existence or reset tokens in HTTP JSON.
- **Reset Verification & Completion (`GET /api/auth/verify-reset-token`, `POST /api/auth/reset-password`, `ResetPasswordPage.tsx`):** Generates cryptographically random 32-byte hex tokens valid for 1 hour. Displays live password strength feedback (`checkPasswordStrength`), updates the `scrypt` password hash, marks the token consumed, and deletes it immediately so links cannot be reused.

---

## Chapter 11: Gmail SMTP and Email Configuration

Password reset emails are dispatched server-side via `nodemailer` using `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM` environment variables (`server.ts:38-65` and `netlify/functions/api.ts:421-485`). When `SMTP_USER` ends with `@gmail.com` and `SMTP_HOST` is omitted, it defaults cleanly to `smtp.gmail.com` (port `587` STARTTLS or `465` SSL). User display names are sanitized via `escapeHtml()` before rendering inside email HTML bodies. If SMTP environment variables are not set, the backend truthfully reports `emailConfigured: false` with setup instructions instead of fabricating delivery.

---

## Chapter 12: Admin Dashboard and Security

All public navigation links to Admin Control Dashboard, Website ZIP downloads, and fake star testimonials were removed from `Header.tsx` and `Footer.tsx`. Owner access remains available at `/admin` (`AdminDashboardPage.tsx`) via real server authentication:
- **Zero Hardcoded Passwords:** Admin credentials are seeded strictly from `ADMIN_EMAIL` / `ADMIN_PASSWORD` environment variables or established once via a locked first-run claim endpoint (`POST /api/admin/claim`, returning `403` once configured).
- **Strict Authorization (`requireAdminRole`):** Every `/api/admin/*` and `/api/download/*` route verifies the HMAC-SHA256 signature and confirms `payload.role === 'admin'`. Unauthenticated requests fail with `401` and non-admin accounts fail with `403`.
- **Anti-Spoofing Frontend Gate:** `getCurrentUser()` (`authService.ts:66-68`) refuses cached `role === 'admin'` profiles from `localStorage` unless an active in-memory bearer token is present.

---

## Chapter 13: User Feedback and Rating System

Fake static reviews, fabricated star ratings, and synthetic user counts were removed from the platform. `FeedbackModal.tsx` submits genuine visitor ratings (1–5) and categorized comments to `POST /api/feedback` (server rate-limited at `10/min`, input length capped and validated). Verified feedback is reviewed and triaged (`new` / `reviewed` / deleted) solely inside the owner `/admin` portal.

---

## Chapter 14: Complete List of Website Tools and Their Functions

This chapter documents every single one of the **22 registered tools** in `src/constants/toolsRegistry.ts`.

### Tool 1: Smart Calculator (`/tools/calculator`)
- **Purpose:** Evaluate mathematical expressions accurately with operator precedence and parentheses.
- **How It Works:** Tokenizes numeric inputs and arithmetic operators in `src/utils/calculator.ts` using a recursive-descent expression evaluator, handling `%`, decimals, and nested brackets while guarding keyboard shortcuts when typing outside the calculator.
- **Technologies / Libraries:** React, TypeScript, custom expression parser (`src/utils/calculator.ts`).
- **Input / Output Formats:** Mathematical expression string / keyboard & button presses → Exact decimal numeric result, calculation history log, clipboard copy.
- **Main Functionality:** `+`, `-`, `×`, `÷`, `%`, parentheses, backspace, clear, history replay, keyboard input.
- **Validation & Error Handling:** Safely catches division by zero, malformed brackets, and invalid syntax without crashing.
- **Testing Performed:** Entered `12 × 5 =` in Chromium UI; ran automated tests in `tests/unit/` and `src/utils/tools.test.ts`.
- **Testing Result:** **PASS** (rendered `60`; all unit assertions passed).

### Tool 2: Secure Password Generator (`/tools/password-generator`)
- **Purpose:** Generate unpredictable, high-entropy passwords locally.
- **How It Works:** Samples uniform random indices via browser Web Crypto `crypto.getRandomValues()` in `src/utils/password.ts` across user-selected character pools.
- **Technologies / Libraries:** React, TypeScript, Web Crypto API.
- **Input / Output Formats:** Length slider (6–64) + charset checkboxes → Random password string, entropy bits & strength rating.
- **Main Functionality:** Uppercase, lowercase, numbers, symbols, exclude ambiguous characters (`l/1/O/0/I`), one-click regenerate & copy.
- **Validation & Error Handling:** Guarantees at least one active character set and enforces minimum/maximum length bounds.
- **Testing Performed:** Generated and toggled character sets in Chromium; verified length and charset compliance in unit tests.
- **Testing Result:** **PASS**.

### Tool 3: Live Word & Text Counter (`/tools/word-counter`)
- **Purpose:** Compute live structural writing metrics and speaking/reading durations.
- **How It Works:** Splits normalized whitespace tokens, sentence delimiters, and double-newline paragraphs inside `src/utils/text.ts` on every keystroke.
- **Technologies / Libraries:** React, TypeScript (`src/utils/text.ts`).
- **Input / Output Formats:** Plain text input → Word count, character count (with & without spaces), sentence count, paragraph count, reading & speaking times.
- **Main Functionality:** Real-time analysis cards, instant clear, sample text, clipboard copy.
- **Validation & Error Handling:** Gracefully handles empty strings, trailing whitespace, and multi-line breaks (`0` counts without `NaN`).
- **Testing Performed:** Typed a 10-word / 2-sentence paragraph in Chromium; verified unit tests.
- **Testing Result:** **PASS** (accurately displayed `WORDS 10`, `56` chars w/ spaces, `47` w/o spaces, `2` sentences, `1` paragraph, `~1 min`).

### Tool 4: Universal Unit Converter (`/tools/unit-converter`)
- **Purpose:** Convert measurements accurately across metric and imperial systems.
- **How It Works:** Maps each unit to a canonical SI base multiplier (or exact affine formulas for temperature scales) in `src/utils/converter.ts`.
- **Technologies / Libraries:** React, TypeScript (`src/utils/converter.ts`).
- **Input / Output Formats:** Numeric value + category + source/target unit → High-precision converted value + swap button.
- **Main Functionality:** Length, Area, Weight & Mass, Temperature (`C`/`F`/`K`), Volume, and Speed conversions.
- **Validation & Error Handling:** Rejects non-numeric text gracefully and preserves precision across extreme scales.
- **Testing Performed:** Switched categories and converted values in Chromium; ran automated test suite.
- **Testing Result:** **PASS**.

### Tool 5: Date of Birth Calculator (`/tools/dob-calculator`)
- **Purpose:** Compute exact calendar age and chronological milestones.
- **How It Works:** Computes calendar-aware year, month, and day differences accounting for actual month lengths (28/29/30/31 days) and leap years in `src/utils/dob.ts`.
- **Technologies / Libraries:** React, TypeScript (`src/utils/dob.ts`).
- **Input / Output Formats:** Birth date + optional target date (`YYYY-MM-DD`) → Years/months/days, weekday born, next birthday countdown, total days/weeks/hours, leap years lived.
- **Main Functionality:** Instant age calculation, milestone breakdown, birthday indicator.
- **Validation & Error Handling:** Rejects future birth dates beyond target date with clear validation messaging.
- **Testing Performed:** Entered `2000-05-15` in Chromium; verified age and birth weekday (`Monday`); ran leap-year unit tests.
- **Testing Result:** **PASS**.

### Tool 6: Loan & Mortgage Calculator (`/tools/loan-calculator`)
- **Purpose:** Calculate EMI, interest cost, payoff horizon, and extra-payment savings.
- **How It Works:** Uses standard amortized loan formulas (`M = P * r * (1+r)^n / ((1+r)^n - 1)`) in `src/utils/loan.ts` with a direct `principal / months` branch for 0% APR.
- **Technologies / Libraries:** React, TypeScript (`src/utils/loan.ts`).
- **Input / Output Formats:** Principal, annual interest rate (%), tenure, optional extra monthly payment → Monthly payment, total interest, payoff savings, month-by-month amortization table.
- **Main Functionality:** Interactive sliders, summary metrics, and full schedule table.
- **Validation & Error Handling:** Guards against zero-interest division errors and negative/zero principal or term inputs.
- **Testing Performed:** Computed standard mortgage schedules in Chromium; ran 0% APR and extra-payment unit assertions.
- **Testing Result:** **PASS**.

### Tool 7: Passport Photo Maker (`/tools/passport-photo-maker`)
- **Purpose:** Prepare compliant high-DPI biometric passport/visa photos and printable 4×6" sheets.
- **How It Works:** Converts physical millimeter sizes to pixels via `mmToPixels(mm, dpi)`, draws zoomed/panned/rotated portraits onto HTML5 Canvas (`src/services/image/passportService.ts`), and builds a multi-copy 4×6" sheet exported as both JPEG and `jsPDF` PDF.
- **Technologies / Libraries:** HTML5 Canvas, `jspdf`, `src/services/image/passportService.ts`.
- **Input / Output Formats:** Input PNG/JPG/WebP → Output cropped PNG/JPG single photo + 4×6" multi-copy JPEG & PDF sheet.
- **Main Functionality:** EU/UK/India (`35×45 mm`), US/OCI (`2×2 in`), China (`33×48 mm`), Custom mm presets, 150/300/600 DPI, zoom/pan/tilt, background base fills.
- **Validation & Error Handling:** Validates 0-byte files, >20MB limits, non-image MIME types, decode failures, and revokes stale ObjectURLs.
- **Testing Performed:** Uploaded `sample.png`, rendered 35×45mm @ 300 DPI, downloaded `hps-passport-photo-35x45mm.jpg` & `hps-passport-print-ready.pdf`.
- **Testing Result:** **PASS**.

### Tool 8: Precision Image Resizer (`/tools/image-resizer`)
- **Purpose:** Resize and re-encode images by exact pixel or physical print units (`mm`, `cm`, `in`).
- **How It Works:** Converts physical units and DPI into pixel dimensions in `src/services/image/resizerService.ts`, scales smoothly on Canvas, and encodes to the chosen format/quality.
- **Technologies / Libraries:** HTML5 Canvas, `src/services/image/resizerService.ts`.
- **Input / Output Formats:** PNG/JPG/WebP → Resized PNG, JPG, or WebP blob with live output byte preview.
- **Main Functionality:** Unit selector, aspect-ratio lock, DPI selector (72/150/300/600), quality slider.
- **Validation & Error Handling:** Validates empty/corrupt/oversized (>20MB) files and cleans up ObjectURLs.
- **Testing Performed:** Uploaded `sample.png`, adjusted resize controls, verified enabled `"Download Resized Image"` output.
- **Testing Result:** **PASS**.

### Tool 9: Image Background Colour Changer (`/tools/image-background-changer`)
- **Purpose:** Replace or remove photo backgrounds with studio colours, custom hex colours, or transparency without altering the person/subject.
- **How It Works:** Auto-samples border/corner backdrop colour (`detectBackgroundColor`) or uses a user-clicked Eyedropper pixel (`src/services/image/backgroundRemovalService.ts`). Computes perceptual Redmean color distance (`colorDistance`), runs 4-neighbor connected flood-fill from all 4 image edges (`Smart Border Fill`) or global chroma matching, applies soft boundary feathering (`edgeSmoothness`), and composites the intact foreground over the new backdrop.
- **Technologies / Libraries:** HTML5 Canvas `ImageData`, Redmean perceptual color distance, Flood-Fill BFS segmentation.
- **Input / Output Formats:** PNG/JPG/WebP → Lossless PNG (supports Transparent alpha) or solid-background JPG.
- **Main Functionality:** 15 color swatches + transparent checker mode, hex color picker, canvas Eyedropper, Tolerance (5–90%) & Feather (0–8 px) sliders, Edited / Split / Original comparison views.
- **Validation & Error Handling:** Validates file size (<=20MB), empty files, image decode failure, and revokes ObjectURLs cleanly.
- **Testing Performed:** Uploaded `sample.png`, clicked `"Passport Sky Blue"` (`#38BDF8`), verified foreground preserved & downloaded valid `sample-bg-changed.png` and `sample-bg-changed.jpg`.
- **Testing Result:** **PASS**.

### Tool 10: Convert All — Hub (`/tools/convert-all`)
- **Purpose:** Provide a central conversion matrix routing users to all 12 format converters.
- **How It Works:** Groups `CONVERTER_CONFIGS` cleanly inside `ConvertAllHub.tsx` and launches `DocumentConverterWorkspace` routes.
- **Technologies / Libraries:** React, TypeScript.
- **Input / Output Formats:** Interactive category & converter route cards.
- **Main Functionality:** Unified entry point across PDF, Word, PowerPoint, and Image workflows.
- **Validation & Error Handling:** Routes strictly to validated converter slugs.
- **Testing Performed:** Loaded `/tools/convert-all` in Chromium across desktop and mobile (`390×844`).
- **Testing Result:** **PASS**.

### Tool 11: Image to PDF Converter (`/tools/image-to-pdf`)
- **Purpose:** Compile one or multiple images into an A4 PDF document.
- **How It Works:** Measures each image's dimensions and draws aspect-fitted pages into a `jsPDF` instance (`src/services/conversion/pdfService.ts`).
- **Technologies / Libraries:** `jspdf`, HTML5 Canvas.
- **Input / Output Formats:** JPG, PNG, WebP (multi-file) → Single `.pdf` file.
- **Main Functionality:** Batch image sequencing, A4 margin fitting, instant preview & download.
- **Validation & Error Handling:** Enforces extension/MIME validation, 50MB limit, and user-facing conversion error alerts.
- **Testing Performed:** Uploaded `sample.png` and executed conversion in Chromium.
- **Testing Result:** **PASS**.

### Tool 12: PDF to Image Extractor (`/tools/pdf-to-image`)
- **Purpose:** Render each page of a PDF file as a crisp PNG image.
- **How It Works:** Loads `ArrayBuffer` into Mozilla `pdfjs-dist` (bundled worker), renders each PDF page onto an HTML5 Canvas, and converts frames to downloadable PNG blobs (`pdfService.ts`).
- **Technologies / Libraries:** `pdfjs-dist`, HTML5 Canvas.
- **Input / Output Formats:** `.pdf` → Per-page `.png` image cards with accessible download buttons.
- **Main Functionality:** Multi-page extraction, thumbnail preview, individual/all download.
- **Validation & Error Handling:** Rejects invalid/empty PDFs cleanly and revokes blob URLs on unmount/reset.
- **Testing Performed:** Uploaded real multi-object `sample.pdf` in Chromium; verified rendered PNG output and enabled Download button.
- **Testing Result:** **PASS**.

### Tool 13: PDF to Word (DOCX) (`/tools/pdf-to-word`)
- **Purpose:** Convert PDF text pages into editable Microsoft Word (`.docx`) documents.
- **How It Works:** Extracts positioned text items per page via `pdfjs-dist`, groups text runs by Y-coordinate lines, and packs structured paragraphs and page breaks via `docx` (`src/services/conversion/docxService.ts`).
- **Technologies / Libraries:** `pdfjs-dist`, `docx`.
- **Input / Output Formats:** `.pdf` → `.docx` Word document.
- **Main Functionality:** Multi-page text extraction, paragraph construction, direct `.docx` download.
- **Validation & Error Handling:** Rejects non-PDF files, empty uploads, and catches parse errors cleanly.
- **Testing Performed:** Uploaded `sample.pdf` in Chromium and verified `.docx` blob generation.
- **Testing Result:** **PASS**.

### Tool 14: Word (DOCX) to PDF (`/tools/word-to-pdf`)
- **Purpose:** Convert Microsoft Word `.docx` files into universal printable PDFs.
- **How It Works:** Decompresses `word/document.xml` via `jszip`, parses headings, paragraphs, tabs, breaks, and XML entities (`extractDocxContent`), and lays out paginated A4 lines using `jsPDF`.
- **Technologies / Libraries:** `jszip`, `jspdf`, `src/services/conversion/docxService.ts`, `pdfService.ts`.
- **Input / Output Formats:** `.docx` → Paginated `.pdf`.
- **Main Functionality:** Multi-page text wrapping, heading emphasis, printable output.
- **Validation & Error Handling:** Rejects malformed/non-DOCX archives with explicit error banners; XML entity decoding unit-tested.
- **Testing Performed:** Uploaded valid OpenXML `sample.docx` in Chromium and verified `.pdf` generation.
- **Testing Result:** **PASS**.

### Tool 15: Image to Word (DOCX) (`/tools/image-to-word`)
- **Purpose:** Embed photos or scanned images inside a formatted Microsoft Word `.docx` document.
- **How It Works:** Normalizes each image onto Canvas, calculates proportional EMU dimensions to fit page margins, and compiles `ImageRun` elements via `docx`.
- **Technologies / Libraries:** `docx`, HTML5 Canvas.
- **Input / Output Formats:** JPG, PNG, WebP → `.docx`.
- **Main Functionality:** Single or multi-image document assembly with clean page framing.
- **Validation & Error Handling:** Validates image decode and 50MB file limit before packaging.
- **Testing Performed:** Uploaded `sample.png` in Chromium and verified `.docx` download readiness.
- **Testing Result:** **PASS**.

### Tool 16: Word (DOCX) to Image (`/tools/word-to-image`)
- **Purpose:** Render Microsoft Word pages as standalone PNG graphic cards.
- **How It Works:** Extracts `.docx` text blocks via `jszip` (`docxService.ts`) and rasterizes formatted typography across wrapped A4-proportioned Canvas sheets exported as `.png`.
- **Technologies / Libraries:** `jszip`, HTML5 Canvas.
- **Input / Output Formats:** `.docx` → Per-page `.png` cards.
- **Main Functionality:** Multi-page pagination, crisp high-contrast card rendering, per-page download.
- **Validation & Error Handling:** Handles missing `document.xml` gracefully and revokes Blob URLs.
- **Testing Performed:** Uploaded `sample.docx` in Chromium and verified PNG card export.
- **Testing Result:** **PASS**.

### Tool 17: Image to PowerPoint (PPTX) (`/tools/image-to-powerpoint`)
- **Purpose:** Package images directly onto 16:9 widescreen PowerPoint slides.
- **How It Works:** Reads image data URIs and aspect dimensions (`pptxService.ts`), centering each image across `10 × 5.625 in` widescreen slides with `pptxgenjs`.
- **Technologies / Libraries:** `pptxgenjs`, HTML5 Canvas.
- **Input / Output Formats:** JPG, PNG, WebP → `.pptx`.
- **Main Functionality:** One slide per uploaded image, clean margins, instant `.pptx` export.
- **Validation & Error Handling:** Validates valid image files within size limit before building presentation.
- **Testing Performed:** Uploaded `sample.png` in Chromium and verified `.pptx` output enabled.
- **Testing Result:** **PASS**.

### Tool 18: PDF to PowerPoint (PPTX) (`/tools/pdf-to-powerpoint`)
- **Purpose:** Convert PDF document pages into native PowerPoint `.pptx` slides.
- **How It Works:** Renders each PDF page via `pdfjs-dist` to PNG frames and inserts full-bleed slide images onto 16:9 `pptxgenjs` slides (`pptxService.ts`).
- **Technologies / Libraries:** `pdfjs-dist`, `pptxgenjs`.
- **Input / Output Formats:** `.pdf` → `.pptx`.
- **Main Functionality:** Preserves exact PDF page layouts on PowerPoint slides.
- **Validation & Error Handling:** Catches malformed PDFs and displays clear loading/error states.
- **Testing Performed:** Uploaded `sample.pdf` in Chromium and confirmed `.pptx` generation.
- **Testing Result:** **PASS**.

### Tool 19: PowerPoint (PPTX) to PDF (`/tools/powerpoint-to-pdf`)
- **Purpose:** Convert PowerPoint `.pptx` presentations into compact PDF handouts.
- **How It Works:** Unzips `ppt/slides/slide*.xml` files with `jszip`, sorts numerically (`slide1.xml`, `slide2.xml`, ...), extracts slide titles and bullets (`extractPptxSlides`), and renders widescreen PDF pages via `jsPDF`.
- **Technologies / Libraries:** `jszip`, `jspdf`, `src/services/conversion/pptxService.ts`.
- **Input / Output Formats:** `.pptx` → Landscape `.pdf` handout.
- **Main Functionality:** Slide title/bullet preservation, slide numbers, instant PDF export.
- **Validation & Error Handling:** Rejects invalid PPTX packages and guards XML parsing safely; parser verified via unit tests.
- **Testing Performed:** Uploaded valid OpenXML `sample.pptx` in Chromium; unit-tested `extractPptxSlides`.
- **Testing Result:** **PASS**.

### Tool 20: PowerPoint (PPTX) to Image (`/tools/powerpoint-to-image`)
- **Purpose:** Export PowerPoint `.pptx` slides as standalone 16:9 PNG graphic cards.
- **How It Works:** Extracts slide hierarchy via `jszip` and draws `1280×720` styled slide canvases in `pptxService.ts`, exporting PNG blobs for each slide.
- **Technologies / Libraries:** `jszip`, HTML5 Canvas.
- **Input / Output Formats:** `.pptx` → `.png` slide images.
- **Main Functionality:** HD slide rasterization, per-slide preview and download.
- **Validation & Error Handling:** Validates archive entries cleanly before rendering canvases.
- **Testing Performed:** Uploaded `sample.pptx` in Chromium and verified PNG card export.
- **Testing Result:** **PASS**.

### Tool 21: JPG to PNG Converter (`/tools/jpg-to-png`)
- **Purpose:** Convert compressed JPEG photographs into lossless PNG images.
- **How It Works:** Decodes the uploaded image cleanly via browser `Image` loader onto HTML5 Canvas and outputs an `image/png` blob (`src/services/conversion/imageService.ts`).
- **Technologies / Libraries:** HTML5 Canvas (`src/services/conversion/imageService.ts`).
- **Input / Output Formats:** `.jpg` / `.jpeg` / `.webp` → `.png`.
- **Main Functionality:** Lossless re-encoding with zero server upload.
- **Validation & Error Handling:** Rejects empty/corrupted files and revokes temporary Blob URLs.
- **Testing Performed:** Converted real raster input in Chromium and verified enabled PNG download.
- **Testing Result:** **PASS**.

### Tool 22: PNG to JPG Converter (`/tools/png-to-jpg`)
- **Purpose:** Convert PNG graphics into compact `.jpg` files with crisp solid white backing.
- **How It Works:** Fills Canvas with solid `#FFFFFF` before compositing PNG alpha pixels so transparent regions turn cleanly white instead of black (`imageService.ts`), then encodes as `image/jpeg`.
- **Technologies / Libraries:** HTML5 Canvas (`src/services/conversion/imageService.ts`).
- **Input / Output Formats:** `.png` → `.jpg`.
- **Main Functionality:** Automatic alpha-to-white flattening and compressed `.jpg` export.
- **Validation & Error Handling:** Validates MIME/size bounds and decodes safely via browser APIs.
- **Testing Performed:** Uploaded `sample.png` in Chromium and verified valid `.jpg` download readiness.
- **Testing Result:** **PASS**.

---

## Chapter 15: Image Background Colour Changer

Added at `/tools/image-background-changer` (`src/tools/image-background-changer/ImageBackgroundChangerTool.tsx` + `src/services/image/backgroundRemovalService.ts`), this tool enables users to change photo backdrops without degrading foreground subjects:
- **Segmentation Modes:** `Smart Border Fill (Safe)` initiates a 4-neighbor BFS flood-fill strictly from image borders so interior colours inside shirts or eyes are untouched; `Global Chroma Match` replaces matching chroma hues globally across the frame.
- **Color Engine:** Uses perceptual Redmean color difference (`colorDistance`) with adjustable Color Tolerance (5–90%) and Edge Feathering (0–8 px) to smooth hair and shoulder transitions.
- **Customization & Export:** Includes 15 curated swatches (including Transparent checkerboard preview), a hex color wheel/input, a live canvas Eyedropper sampler, Edited/Split/Original preview modes, and lossless PNG + solid JPG downloads.

---

## Chapter 16: File Uploading and Conversion System

File handling across all image and document converters follows a strict safety lifecycle:
1. **Input Checks:** Rejects 0-byte uploads, enforces file size caps (20MB on Canvas photo editors, 50MB on multi-file document converters), and validates file MIME types/extensions (`image/*`, `.pdf`, `.docx`, `.pptx`).
2. **Decode Verification:** Probes images using `Image.onload` / `Image.onerror` and catches binary/XML parser errors (`pdfjs-dist`, `jszip`) before clearing loading indicators.
3. **Memory Hygiene:** Tracks temporary `blob:` URLs via React refs and invokes `URL.revokeObjectURL()` upon image replacement or component unmount to prevent browser memory leaks.

---

## Chapter 17: Website Folder and Source Code Structure

The repository cleanly separates UI components (`src/components/`), route views (`src/pages/`), registered tool workspaces (`src/tools/<slug>/`), pure calculation utilities (`src/utils/`), client conversion engines (`src/services/`), visual themes (`src/themes/`), local Express API (`server.ts`), serverless Netlify handler (`netlify/functions/api.ts`), tests (`tests/`), and engineering docs (`Documentation/`). Refer to `Documentation/PROJECT_STRUCTURE.md` for the full annotated file tree.

---

## Chapter 18: Mobile Responsive Design

The responsive design overhaul keeps the 1440px laptop experience compact and authoritative while adapting seamlessly to tablets (`768×1024`) and mobile phones (`390×844`):
- **Single-Row Adaptive Header:** Adjusted compact logo sizing (`Logo.tsx`) and responsive spacing (`Header.tsx`) so header buttons, search trigger, theme button, and sign-in fit cleanly without wrapping or clipping on tablet/mobile.
- **Responsive Grids & Cards:** Homepage tool cards, converter dropzones, passport controls, and calculation outputs stack vertically on small viewports (`grid-cols-1 sm:grid-cols-2 lg:grid-cols-3`) with comfortable tap targets.
- **Verified Zero Overflow:** Automated Chromium measurement verified `scrollWidth <= innerWidth` across all 26 application routes at `390×844`.

---

## Chapter 19: Website Privacy and Security Features

Key verified security protections include:
- Per-user salted `scrypt` password hashing with `crypto.timingSafeEqual` verification.
- Signed `HMAC-SHA256` 7-day bearer tokens stored exclusively in memory (`inMemoryAuthToken`) on the client.
- Removal of all public Admin links, public source-ZIP downloads, and fake star testimonials/reviews.
- Server-enforced owner authorization (`requireAdminRole`), least-privilege `'user'` role locking on self-registration, single-use random 32-byte reset tokens, IP rate limiting, HTML entity escaping in outbound emails, and server-side API secret isolation (`GEMINI_API_KEY`, `ADMIN_PASSWORD`, `SESSION_SECRET`, `SMTP_PASS`).

---

## Chapter 20: Netlify Hosting and Deployment Configuration

Netlify production hosting uses `netlify.toml` and `public/_redirects` to prioritize `/api/* → /.netlify/functions/api/:splat (200)` ahead of `/* → /index.html (200)`. This prevents SPA rewrites from serving HTML pages to `/api/auth/*` endpoints. `src/services/auth/authService.ts` adds a second JSON guard inspecting `Content-Type` and HTML prefixes before calling `JSON.parse()`. Environment variables configured in Netlify's UI (`SESSION_SECRET`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `SMTP_*`) activate persistent owner authentication and Gmail SMTP reset emails.

---

## Chapter 21: Testing Methods and Testing Results

- **Unit & Integration Tests (`npm test`):** 28 tests in `tests/**/*.test.ts` passed (`28/28`).
- **Pure Logic Tests (`src/utils/tools.test.ts`):** 6 tests passed (`6/6`).
- **TypeScript & Production Build:** `tsc --noEmit` (`0` errors) and `vite build` succeeded cleanly.
- **Headless Chromium Verification (`playwright-cli`):** Verified all 22 tools + Convert All Hub with real `.pdf`, `.docx`, `.pptx`, and `.png` fixtures, zero horizontal overflow at `390×844`, clean tablet (`768×1024`) and desktop (`1440×900`) screenshots, interactive Auth / Forgot Password / AI Help Desk / Feedback flows, and HTTP status checks (`201`, `200`, `401`, `403`).
- **Scope Boundary:** Live email delivery to an external remote Gmail inbox is explicitly documented as **NOT TESTED** until production SMTP credentials are exercised against a real mailbox.

---

## Chapter 22: Known Issues and Their Solutions

| Issue Investigated | Root Cause | Resolution Applied |
| :--- | :--- | :--- |
| Registration error: `"Unexpected token '<', '<!DOCTYPE ...' is not valid JSON"` | Static SPA redirect could serve `index.html` for `/api/*` paths when unrouted. | Added Netlify redirect priority (`/api/*` → function before `/*` → `index.html`), added `netlify/functions/api.ts`, and implemented HTML-safe parsing in `requestApiJson()`. |
| Auth modal hiding `"Forgot Password?"` after Sign Up → Sign Out | `AuthModal.tsx` retained `viewMode === 'signup'` across sign-out and close actions. | Updated `AuthModal.tsx` to reset `viewMode` to `'signin'` and clear password/error state on login, registration, and sign-out. |
| Tablet header wrapping (`768×1024`) | Logo and right action bar exceeded narrow tablet horizontal budget. | Tightened responsive spacing and logo/label breakpoints in `Logo.tsx` and `Header.tsx`. |
| Missing ObjectURL revocation & zero-byte checks on image tools | Uploaded blobs could stay retained across repeated uploads; empty files lacked early feedback. | Added `prev*UrlRef` cleanup and 0-byte / 20MB / MIME checks in `ImageBackgroundChangerTool.tsx`, `PassportPhotoTool.tsx`, and `ImageResizerTool.tsx`. |
| Hardcoded sample admin password in `SETUP_GUIDE.md` | Legacy setup guide example showed a static sample password. | Replaced with empty `ADMIN_PASSWORD=""` template referencing environment variables and one-time `/admin` claim. |

---

## Chapter 23: Future Improvements

1. **Persistent Database Backend (PostgreSQL / Firestore):** Migrate `/api/*` user accounts, feedback records, and password reset tokens from in-memory / `/tmp/hps_store.json` storage to a managed database for multi-region durability.
2. **ML/WebGPU Portrait Matting:** Enhance `ImageBackgroundChangerTool` optionally with an on-device WebGPU/WASM segmentation model for complex hair strands against textured backgrounds while retaining zero server uploads.
3. **E2E CI Pipeline:** Wire headless Playwright smoke checks and `npm test` into GitHub Actions on pull requests alongside automated Netlify previews.

---

## Chapter 24: Conclusion

**HPS Tools** successfully combines **22 privacy-first, client-side utilities** with a mobile-responsive interface, genuine AI Assistant & Help Desk guidance, Netlify serverless APIs, real forgot-password recovery infrastructure, and verified owner-only administrative controls. Every tool, responsive breakpoint, API route, and security control was inspected, repaired where gaps existed, and verified end-to-end before delivery.
