# Security Summary

**Reviewed Files**: 172
**Issues Resolved**: 3

### Issues Resolved
| Area | File | Line | What Was Happening | Impact | Status | How It Was Fixed |
|---|---|---|---|---|---|---|
| Hardcoded Example Admin Secret | `Documentation/SETUP_GUIDE.md` | 65 | Setup documentation contained a concrete sample admin password string instead of a neutral placeholder. | Low | Fixed | Replaced with an empty `ADMIN_PASSWORD=""` template referencing environment variables and the one-time `/admin` claim flow. |
| Auth Modal State After Sign-Out | `src/components/auth/AuthModal.tsx` | 89–118 | After signing up and signing out, reopening the authentication modal retained the Sign Up view mode instead of Sign In, obscuring the Forgot Password recovery path. | Low | Fixed | Reset `viewMode` to `'signin'` and cleared `password` and `errorMessage` on successful login, registration, and sign-out. |
| Client Token Storage & Admin Gate | `src/services/auth/authService.ts` | 25–68 | Legacy bearer tokens persisted in browser storage could weaken session boundaries if accessed by third-party scripts or stale admin profiles remained cached. | Medium | Fixed | Stored active bearer tokens strictly in memory (`inMemoryAuthToken`), removed legacy token keys on load/save, and blocked admin UI access unless an active token exists. |

### Safeguards Verified
| Area | File | How It's Protected |
|---|---|---|
| API Keys & Secrets | `server.ts` | `GEMINI_API_KEY`, `SESSION_SECRET`, `ADMIN_PASSWORD`, and `SMTP_PASS` are loaded strictly from server `process.env` and never bundled into client assets. |
| Owner Admin Access Control | `server.ts` | `requireAdminRole` verifies HMAC-SHA256 bearer signatures and checks `role === 'admin'` on all `/api/admin/*` and `/api/download/*` routes, returning `401` or `403`. |
| Serverless RBAC & Admin Lock | `netlify/functions/api.ts` | Mirrors `requireAdminRole`, `scrypt` password hashing, and one-time `/api/admin/claim` lock across Netlify Functions. |
| Password Storage | `server.ts` | Uses per-user `crypto.randomBytes(16)` salts with `crypto.scryptSync(..., 64)` and `crypto.timingSafeEqual` verification. |
| Self-Registration Least Privilege | `server.ts` | `POST /api/auth/register` always assigns `role: 'user'` server-side and ignores any elevated role supplied by callers. |
| Email Template Injection Guard | `server.ts` | Escapes user display names via `escapeHtml()` before interpolating into HTML password-reset emails. |
| Password Reset Token Lifecycle | `server.ts` | Generates 32-byte random tokens, enforces 1-hour expiration, limits requests per IP, hides tokens from HTTP JSON responses, and deletes tokens on single-use reset. |
| Safe JSON Response Handling | `src/services/auth/authService.ts` | Inspects `Content-Type` and leading HTML tags prior to `JSON.parse()` so static HTML fallback responses return structured error objects instead of crashes. |
| File Upload Validation | `src/tools/image-background-changer/ImageBackgroundChangerTool.tsx` | Rejects empty (`0`-byte), oversized (`>20MB`), or non-image uploads, validates decode via `Image.onerror`, and revokes temporary Object URLs. |

---

## PoC Verification

### Unauthenticated & Non-Admin Access to Owner Dashboard Endpoints

#### Summary
| Field | Value |
|---|---|
| Issue Type | Missing Authorization Check / Role Escalation |
| Impact | High |
| Affected File | `server.ts:226-242, 346-353, 607-657` |
| Test Scenario | Sending a registration request attempting to set `role: "admin"` followed by requesting `GET /api/admin/feedback` anonymously and with the registered user's bearer token. |

#### How It Was Fixed
`POST /api/auth/register` assigns `role: 'user'` explicitly without reading role fields from `req.body`, and `requireAdminRole` validates both the HMAC-SHA256 bearer token signature and `payload.role === 'admin'` before executing any `/api/admin/*` route handler.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Caller submits `{ email, name, password, role: "admin" }` to `/api/auth/register` | Request enters `server.ts:321` |
| 2 | Server ignores `req.body.role` and sets `role: 'user'` (`server.ts:351`) before signing token | Returned token payload carries `role: "user"` |
| 3 | Caller requests `GET /api/admin/feedback` with no header (`server.ts:228`) or with user token (`server.ts:235`) | Guard rejects unauthenticated (`401`) and non-admin (`403`) callers |

#### Conclusion
**Fix Verified** - Neither anonymous visitors nor self-registered users can obtain admin privileges or read/modify admin feedback and configuration endpoints.

---

### HTML Script Injection in Password Reset Emails

#### Summary
| Field | Value |
|---|---|
| Issue Type | Unsanitized HTML Rendering in Outbound Email |
| Impact | Medium |
| Affected File | `server.ts:244-251, 441-458` |
| Test Scenario | Registering a user with display name `<img src=x onerror=alert(1)>` and requesting a password recovery email via `POST /api/auth/forgot-password`. |

#### How It Was Fixed
User-supplied names are passed through `escapeHtml()` (`server.ts:244-251`) to encode `<`, `>`, `&`, `"`, and `'` into HTML entities before embedding inside the email HTML body (`server.ts:441`, `netlify/functions/api.ts:463`).

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Recovery request resolves existing account (`server.ts:413`) with unescaped `name` | Account found |
| 2 | `escapeHtml(existingUser.name)` encodes `<img src=x onerror=alert(1)>` (`server.ts:441`) | Angle brackets become `&lt;` / `&gt;` |
| 3 | Safe entity string is placed inside email markup (`server.ts:450`) | **Rendered as harmless text** |

#### Conclusion
**Fix Verified** - Malicious markup in registered profile names is entity-encoded before email template interpolation.

---

### Password Reset Token Exposure & Replay

#### Summary
| Field | Value |
|---|---|
| Issue Type | Token Leakage / Single-Use Replay |
| Impact | High |
| Affected File | `server.ts:471-548` |
| Test Scenario | Submitting `POST /api/auth/forgot-password`, checking response JSON for leaked tokens, resetting password once with a valid token, and replaying the exact same token a second time. |

#### How It Was Fixed
`/api/auth/forgot-password` excludes all token values from HTTP JSON responses (delivering the link exclusively via server-side SMTP), and `/api/auth/reset-password` deletes consumed tokens immediately after updating the user's `scrypt` password hash.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | `POST /api/auth/forgot-password` returns enumeration-safe status JSON (`server.ts:471-481`) | No token present in HTTP response |
| 2 | First `POST /api/auth/reset-password` verifies unused, unexpired record (`server.ts:524`) | Updates password hash & executes `resetTokens.delete(...)` (`server.ts:542`) |
| 3 | Second `POST /api/auth/reset-password` replaying same token finds no record (`server.ts:523-526`) | Rejected with `400 Bad Request` |

#### Conclusion
**Fix Verified** - Password recovery tokens are never leaked in API responses and cannot be reused after a successful reset.

---

### Cached LocalStorage Admin Spoofing

#### Summary
| Field | Value |
|---|---|
| Issue Type | Client-Side Session Spoofing |
| Impact | High |
| Affected File | `src/services/auth/authService.ts:25-68` |
| Test Scenario | Writing a fabricated `{ role: "admin" }` JSON object into browser `localStorage` (`hps_current_user_session`) without authenticating on the backend and loading `/admin`. |

#### How It Was Fixed
Active bearer tokens are stored strictly in JavaScript module memory (`inMemoryAuthToken`), and `getCurrentUser()` (`authService.ts:66-68`) rejects any cached `admin` profile when no valid in-memory bearer token exists, while `/api/admin/*` enforces server-side token signatures.

#### Step-by-Step Trace
| Step | What Happens in the Code | Outcome |
|---|---|---|
| 1 | Crafted admin profile placed in `localStorage` without logging in | Page reads `getCurrentUser()` (`authService.ts:58`) |
| 2 | Guard checks `parsed?.role === 'admin' && !inMemoryAuthToken` (`authService.ts:66`) | Returns `null`; `/admin` shows login challenge |
| 3 | Direct API call without valid HMAC token hits `requireAdminRole` (`server.ts:229`) | Rejected with `401` / `403` |

#### Conclusion
**Fix Verified** - Tampering with browser `localStorage` cannot unlock admin UI state or protected server endpoints.
