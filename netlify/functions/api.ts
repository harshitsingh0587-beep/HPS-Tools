import crypto from 'node:crypto';
import fs from 'node:fs';
import nodemailer from 'nodemailer';

// Netlify Serverless API Handler for HPS Tools
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : '';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@hpstools.com').trim().toLowerCase();

interface ServerUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: 'admin' | 'user';
  createdAt: string;
}

interface ServerFeedback {
  id: string;
  userName: string;
  userEmail: string;
  rating: number;
  category: string;
  comment: string;
  timestamp: string;
  status: 'new' | 'reviewed';
}

interface ServerWorkItem {
  id: string;
  userId: string;
  type: string;
  title: string;
  content: string;
  timestamp: string;
}

interface PasswordResetToken {
  token: string;
  email: string;
  expiresAt: number;
  used: boolean;
  createdAt: number;
}

const DATA_STORE_PATH = '/tmp/hps_store.json';

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt:')) return false;
  const parts = storedHash.split(':');
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const originalBuf = Buffer.from(originalHex, 'hex');
  if (derived.length !== originalBuf.length) return false;
  return crypto.timingSafeEqual(derived, originalBuf);
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local[0]}${'*'.repeat(local.length - 2)}${local[local.length - 1]}@${domain}`;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function createToken(userId: string, role: string): string {
  const payload = `${userId}:${role}:${Date.now()}`;
  const signature = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');
  return Buffer.from(`${payload}:${signature}`).toString('base64');
}

function verifyToken(token: string): { userId: string; role: string } | null {
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf8');
    const parts = decoded.split(':');
    if (parts.length !== 4) return null;
    const [userId, role, timestampStr, signature] = parts;
    const payload = `${userId}:${role}:${timestampStr}`;
    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payload).digest('hex');

    const sigBuf = Buffer.from(signature, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    const timestamp = parseInt(timestampStr, 10);
    if (Date.now() - timestamp > 7 * 24 * 60 * 60 * 1000) return null;

    return { userId, role };
  } catch {
    return null;
  }
}

let store = {
  users: [] as ServerUser[],
  feedbackList: [] as ServerFeedback[],
  userWorkList: [] as ServerWorkItem[],
  resetTokens: [] as PasswordResetToken[],
  siteConfig: {
    announcementEnabled: false,
    announcementText: '',
    brandTagline: 'Simple Tools. One Place.',
    creatorName: 'Harshit',
    creatorHub: 'harshit.hub',
  },
};

try {
  if (fs.existsSync(DATA_STORE_PATH)) {
    const raw = fs.readFileSync(DATA_STORE_PATH, 'utf-8');
    const parsed = JSON.parse(raw);
    if (parsed && Array.isArray(parsed.users)) {
      store = { ...store, ...parsed, resetTokens: parsed.resetTokens || [] };
    }
  }
} catch {
  // Ignore corrupted /tmp cache
}

if (ENV_ADMIN_PASSWORD) {
  const existingAdminIdx = store.users.findIndex((u) => u.role === 'admin' && u.email.toLowerCase() === ADMIN_EMAIL);
  const envAdmin: ServerUser = {
    id: 'usr-admin-1',
    email: ADMIN_EMAIL,
    name: 'Harshit',
    passwordHash: hashPassword(ENV_ADMIN_PASSWORD),
    role: 'admin',
    createdAt: new Date().toISOString(),
  };
  if (existingAdminIdx >= 0) {
    store.users[existingAdminIdx] = envAdmin;
  } else {
    store.users.push(envAdmin);
  }
}

function saveStore() {
  try {
    fs.writeFileSync(DATA_STORE_PATH, JSON.stringify(store));
  } catch {
    // Read-only filesystem fallback
  }
}

// Per-endpoint rate limiting (in-memory)
const rateLimits = new Map<string, { count: number; resetTime: number }>();
function checkRateLimit(key: string, limit: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = rateLimits.get(key);
  if (!entry || now > entry.resetTime) {
    rateLimits.set(key, { count: 1, resetTime: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count++;
  return true;
}

function buildHeaders(origin?: string) {
  const base: Record<string, string> = {
    'Content-Type': 'application/json',
    'Cache-Control': 'no-store',
  };
  if (
    origin &&
    (origin.startsWith('http://localhost') ||
      origin.startsWith('https://hps-tools') ||
      origin.endsWith('.netlify.app') ||
      origin.endsWith('.ai.studio'))
  ) {
    base['Access-Control-Allow-Origin'] = origin;
    base['Access-Control-Allow-Headers'] = 'Content-Type, Authorization';
    base['Access-Control-Allow-Methods'] = 'GET, POST, PATCH, DELETE, OPTIONS';
    base['Vary'] = 'Origin';
  }
  return base;
}

function jsonResponse(statusCode: number, data: any, origin?: string) {
  return {
    statusCode,
    headers: buildHeaders(origin),
    body: JSON.stringify(data),
  };
}

/**
 * Node test-suite helper to verify generated reset tokens without ever exposing tokens over HTTP.
 */
export function _getResetTokenForTesting(email: string): string | undefined {
  if (process.env.NODE_ENV === 'production') return undefined;
  const rec = store.resetTokens.find(
    (t) => t.email.toLowerCase() === email.trim().toLowerCase() && !t.used
  );
  return rec?.token;
}

export const handler = async (event: any, _context: any) => {
  const reqOrigin = event.headers?.origin || event.headers?.Origin;

  if (event.httpMethod === 'OPTIONS') {
    return {
      statusCode: 204,
      headers: buildHeaders(reqOrigin),
      body: '',
    };
  }

  let reqPath = event.path || '';
  reqPath = reqPath.replace(/^\/\.netlify\/functions\/api/, '/api');
  if (!reqPath.startsWith('/api')) {
    reqPath = '/api' + reqPath;
  }
  reqPath = reqPath.replace(/\/$/, '');

  const method = (event.httpMethod || 'GET').toUpperCase();
  const clientIp = event.headers?.['client-ip'] || event.headers?.['x-forwarded-for'] || 'client';

  let body: any = {};
  if (event.body) {
    try {
      body = JSON.parse(event.body);
    } catch {
      return jsonResponse(400, { error: 'Invalid JSON request payload.' }, reqOrigin);
    }
  }

  const authHeader = event.headers?.authorization || event.headers?.Authorization;
  let tokenUser: { userId: string; role: string } | null = null;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    tokenUser = verifyToken(authHeader.split(' ')[1]);
  }

  // --- 0. GET /api/admin/status & POST /api/admin/claim ---
  if (method === 'GET' && reqPath === '/api/admin/status') {
    const adminUser = store.users.find((u) => u.role === 'admin');
    return jsonResponse(
      200,
      {
        adminConfigured: Boolean(adminUser),
        adminEmail: adminUser ? maskEmail(adminUser.email) : ADMIN_EMAIL,
      },
      reqOrigin
    );
  }

  if (method === 'POST' && reqPath === '/api/admin/claim') {
    if (!checkRateLimit(`admin-claim:${clientIp}`, 5, 60000)) {
      return jsonResponse(429, { error: 'Too many requests. Please wait a minute.' }, reqOrigin);
    }
    const existingAdmin = store.users.find((u) => u.role === 'admin');
    if (existingAdmin) {
      return jsonResponse(403, { error: 'Administrator account is already configured. Please sign in.' }, reqOrigin);
    }

    const { email, password, name } = body;
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return jsonResponse(400, { error: 'Administrator email and password are required.' }, reqOrigin);
    }
    if (password.length < 8 || password.length > 128) {
      return jsonResponse(400, { error: 'Administrator password must be between 8 and 128 characters.' }, reqOrigin);
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.includes('@') || !normalizedEmail.includes('.')) {
      return jsonResponse(400, { error: 'Please provide a valid email address.' }, reqOrigin);
    }

    const cleanName = typeof name === 'string' && name.trim() ? name.trim().slice(0, 60) : 'Harshit';
    const adminUser: ServerUser = {
      id: 'usr-admin-1',
      email: normalizedEmail,
      name: cleanName,
      passwordHash: hashPassword(password),
      role: 'admin',
      createdAt: new Date().toISOString(),
    };
    store.users.push(adminUser);
    saveStore();

    const token = createToken(adminUser.id, adminUser.role);
    return jsonResponse(
      201,
      {
        token,
        user: {
          id: adminUser.id,
          email: adminUser.email,
          name: adminUser.name,
          role: adminUser.role,
          joinedAt: adminUser.createdAt,
        },
      },
      reqOrigin
    );
  }

  // --- 1. POST /api/auth/register ---
  if (method === 'POST' && (reqPath === '/api/auth/register' || reqPath === '/api/register')) {
    if (!checkRateLimit(`register:${clientIp}`, 10, 60000)) {
      return jsonResponse(429, { error: 'Too many registration attempts. Please wait a minute.' }, reqOrigin);
    }

    const { email, name, password } = body;
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return jsonResponse(400, { error: 'Valid email and password are required.' }, reqOrigin);
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail.includes('@') || !normalizedEmail.includes('.')) {
      return jsonResponse(400, { error: 'Please enter a valid email address.' }, reqOrigin);
    }

    if (password.length < 6 || password.length > 128) {
      return jsonResponse(400, { error: 'Password must be between 6 and 128 characters long.' }, reqOrigin);
    }

    if (store.users.some((u) => u.email.toLowerCase() === normalizedEmail)) {
      return jsonResponse(409, { error: 'An account with this email address already exists.' }, reqOrigin);
    }

    const cleanName =
      typeof name === 'string' && name.trim() ? name.trim().slice(0, 80) : normalizedEmail.split('@')[0];
    const newUser: ServerUser = {
      id: 'usr-' + Date.now().toString(36) + '-' + crypto.randomBytes(3).toString('hex'),
      email: normalizedEmail,
      name: cleanName,
      passwordHash: hashPassword(password),
      role: 'user',
      createdAt: new Date().toISOString(),
    };

    store.users.push(newUser);
    saveStore();

    const token = createToken(newUser.id, newUser.role);
    return jsonResponse(
      201,
      {
        token,
        user: {
          id: newUser.id,
          email: newUser.email,
          name: newUser.name,
          role: newUser.role,
          joinedAt: newUser.createdAt,
        },
      },
      reqOrigin
    );
  }

  // --- 2. POST /api/auth/login ---
  if (method === 'POST' && (reqPath === '/api/auth/login' || reqPath === '/api/login')) {
    if (!checkRateLimit(`login:${clientIp}`, 8, 60000)) {
      return jsonResponse(429, { error: 'Too many login attempts. Please wait a minute.' }, reqOrigin);
    }

    const { email, password } = body;
    if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
      return jsonResponse(400, { error: 'Email and password are required.' }, reqOrigin);
    }

    if (password.length > 128) {
      return jsonResponse(401, { error: 'Invalid email or password.' }, reqOrigin);
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);

    if (!user || !verifyPassword(password, user.passwordHash)) {
      return jsonResponse(401, { error: 'Invalid email or password.' }, reqOrigin);
    }

    const token = createToken(user.id, user.role);
    return jsonResponse(
      200,
      {
        token,
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          joinedAt: user.createdAt,
        },
      },
      reqOrigin
    );
  }

  // --- 2a. POST /api/auth/forgot-password ---
  if (method === 'POST' && (reqPath === '/api/auth/forgot-password' || reqPath === '/api/forgot-password')) {
    if (!checkRateLimit(`forgot:${clientIp}`, 5, 15 * 60000)) {
      return jsonResponse(429, { error: 'Too many password reset requests. Please wait a few minutes before trying again.' }, reqOrigin);
    }

    const { email } = body;
    if (!email || typeof email !== 'string') {
      return jsonResponse(400, { error: 'A valid email address is required.' }, reqOrigin);
    }

    const smtpUser = process.env.SMTP_USER;
    const smtpPass = process.env.SMTP_PASS;
    const smtpHost =
      process.env.SMTP_HOST ||
      (smtpUser && smtpUser.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : undefined);
    const smtpPort = parseInt(process.env.SMTP_PORT || '587', 10);
    const smtpSecure = process.env.SMTP_SECURE === 'true' || smtpPort === 465;
    const smtpFrom =
      process.env.SMTP_FROM ||
      (smtpUser ? `HPS Tools Security <${smtpUser}>` : 'HPS Tools Security <security@hpstools.com>');
    const isEmailConfigured = Boolean(smtpHost && smtpUser && smtpPass);

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = store.users.find((u) => u.email.toLowerCase() === normalizedEmail);
    let emailDelivered = false;

    if (existingUser) {
      const token = crypto.randomBytes(32).toString('hex');
      const expiresAt = Date.now() + 60 * 60 * 1000;

      store.resetTokens = store.resetTokens.filter((t) => t.email.toLowerCase() !== normalizedEmail);
      store.resetTokens.push({
        token,
        email: normalizedEmail,
        expiresAt,
        used: false,
        createdAt: Date.now(),
      });
      saveStore();

      const host = event.headers?.host || 'hps-tools.ai.studio';
      const protocol = (event.headers?.['x-forwarded-proto'] || 'https') === 'https' ? 'https' : 'http';
      const resetUrl = `${protocol}://${host}/reset-password?token=${token}`;

      if (isEmailConfigured) {
        try {
          const transporter = nodemailer.createTransport({
            host: smtpHost,
            port: smtpPort,
            secure: smtpSecure,
            auth: { user: smtpUser, pass: smtpPass },
          });
          const safeName = escapeHtml(existingUser.name);
          await transporter.sendMail({
            from: smtpFrom,
            to: normalizedEmail,
            subject: 'Reset your HPS Tools password',
            text: `Hello ${existingUser.name},\n\nClick the link below to reset your HPS Tools password (expires in 1 hour, single-use):\n${resetUrl}\n\nIf you did not request this, ignore this email.`,
            html: `
              <div style="font-family: sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px;">
                <h2 style="color: #0f172a; margin-top: 0;">Reset Your Password</h2>
                <p style="color: #475569; font-size: 14px;">Hello <strong>${safeName}</strong>,</p>
                <p style="color: #475569; font-size: 14px;">Click below to choose a new password for your HPS Tools account:</p>
                <div style="margin: 20px 0;">
                  <a href="${resetUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold;">Reset Password</a>
                </div>
                <p style="color: #64748b; font-size: 12px;">This link expires in 1 hour and works once.</p>
              </div>
            `,
          });
          emailDelivered = true;
        } catch (err) {
          console.error('[Netlify HPS Security] SMTP delivery error:', err);
        }
      }
    }

    // Enumeration-safe response; never return reset tokens in HTTP JSON
    return jsonResponse(
      200,
      {
        success: true,
        message: isEmailConfigured
          ? 'If an account is associated with this email address, a password reset link has been sent.'
          : 'Password reset emails cannot be dispatched because server Gmail SMTP credentials are not configured.',
        emailConfigured: isEmailConfigured,
        emailDelivered,
        diagnostic: !isEmailConfigured
          ? 'Set SMTP_HOST (smtp.gmail.com), SMTP_PORT (587), SMTP_USER (Gmail address), and SMTP_PASS (Gmail App Password) in Netlify environment variables to enable reset emails.'
          : undefined,
      },
      reqOrigin
    );
  }

  // --- 2b. GET /api/auth/verify-reset-token ---
  if (method === 'GET' && (reqPath === '/api/auth/verify-reset-token' || reqPath === '/api/verify-reset-token')) {
    const token = (event.queryStringParameters?.token || '').trim();
    if (!token) {
      return jsonResponse(400, { valid: false, error: 'Password reset token is required.' }, reqOrigin);
    }

    const record = store.resetTokens.find((t) => t.token === token);
    if (!record) {
      return jsonResponse(400, { valid: false, error: 'Password reset token is invalid or has expired.' }, reqOrigin);
    }

    if (record.used) {
      return jsonResponse(400, { valid: false, error: 'This password reset link has already been used. Please request a new one.' }, reqOrigin);
    }

    if (Date.now() > record.expiresAt) {
      store.resetTokens = store.resetTokens.filter((t) => t.token !== token);
      saveStore();
      return jsonResponse(400, { valid: false, error: 'This password reset link has expired (links expire after 1 hour). Please request a new one.' }, reqOrigin);
    }

    return jsonResponse(200, { valid: true, email: maskEmail(record.email) }, reqOrigin);
  }

  // --- 2c. POST /api/auth/reset-password ---
  if (method === 'POST' && (reqPath === '/api/auth/reset-password' || reqPath === '/api/reset-password')) {
    if (!checkRateLimit(`reset:${clientIp}`, 5, 15 * 60000)) {
      return jsonResponse(429, { error: 'Too many reset attempts. Please wait a few minutes.' }, reqOrigin);
    }

    const { token, newPassword } = body;
    if (!token || !newPassword || typeof token !== 'string' || typeof newPassword !== 'string') {
      return jsonResponse(400, { error: 'Valid reset token and new password are required.' }, reqOrigin);
    }

    const cleanToken = token.trim();
    const record = store.resetTokens.find((t) => t.token === cleanToken);
    if (!record || record.used || Date.now() > record.expiresAt) {
      return jsonResponse(400, { error: 'Password reset token is invalid, expired, or has already been used.' }, reqOrigin);
    }

    if (newPassword.length < 6 || newPassword.length > 128) {
      return jsonResponse(400, { error: 'New password must be between 6 and 128 characters long.' }, reqOrigin);
    }

    const user = store.users.find((u) => u.email.toLowerCase() === record.email.toLowerCase());
    if (!user) {
      return jsonResponse(400, { error: 'User account associated with this token was not found.' }, reqOrigin);
    }

    user.passwordHash = hashPassword(newPassword);
    record.used = true;
    store.resetTokens = store.resetTokens.filter((t) => t.token !== cleanToken);
    saveStore();

    return jsonResponse(
      200,
      {
        success: true,
        message: 'Your password has been successfully reset. You may now sign in with your new password.',
      },
      reqOrigin
    );
  }

  // --- 3. GET /api/auth/me ---
  if (method === 'GET' && reqPath === '/api/auth/me') {
    if (!tokenUser) {
      return jsonResponse(401, { error: 'Authentication required. Please sign in.' }, reqOrigin);
    }

    const user = store.users.find((u) => u.id === tokenUser!.userId);
    if (!user) {
      return jsonResponse(404, { error: 'User record not found.' }, reqOrigin);
    }

    return jsonResponse(
      200,
      {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          joinedAt: user.createdAt,
        },
      },
      reqOrigin
    );
  }

  // --- 4. Public Feedback: POST /api/feedback ---
  if (method === 'POST' && reqPath === '/api/feedback') {
    if (!checkRateLimit(`feedback:${clientIp}`, 10, 60000)) {
      return jsonResponse(429, { error: 'Too many feedback submissions. Please wait a minute.' }, reqOrigin);
    }

    const { userName, userEmail, rating, category, comment } = body;
    if (!comment || typeof comment !== 'string' || comment.trim().length === 0) {
      return jsonResponse(400, { error: 'Comment is required.' }, reqOrigin);
    }

    const numRating = Number(rating);
    if (isNaN(numRating) || numRating < 1 || numRating > 5) {
      return jsonResponse(400, { error: 'Rating must be an integer between 1 and 5.' }, reqOrigin);
    }

    const newFeedback: ServerFeedback = {
      id: 'fb-' + Date.now().toString(36) + '-' + crypto.randomBytes(2).toString('hex'),
      userName: typeof userName === 'string' && userName.trim() ? userName.trim().slice(0, 80) : 'Anonymous Visitor',
      userEmail: typeof userEmail === 'string' && userEmail.trim() ? userEmail.trim().slice(0, 120) : 'Not provided',
      rating: Math.round(numRating),
      category: typeof category === 'string' ? category.slice(0, 50) : 'General',
      comment: comment.trim().slice(0, 2000),
      timestamp: new Date().toISOString(),
      status: 'new',
    };

    store.feedbackList.unshift(newFeedback);
    saveStore();
    return jsonResponse(201, { success: true, feedback: newFeedback }, reqOrigin);
  }

  // --- 5. Protected Admin: GET /api/admin/feedback ---
  if (method === 'GET' && reqPath === '/api/admin/feedback') {
    if (!tokenUser || tokenUser.role !== 'admin') {
      return jsonResponse(403, { error: 'Access denied: Administrator privileges required.' }, reqOrigin);
    }
    return jsonResponse(200, { feedbackList: store.feedbackList }, reqOrigin);
  }

  // --- 6. Protected Admin: PATCH / DELETE /api/admin/feedback/:id ---
  if (method === 'PATCH' && reqPath.startsWith('/api/admin/feedback/')) {
    if (!tokenUser || tokenUser.role !== 'admin') {
      return jsonResponse(403, { error: 'Access denied: Administrator privileges required.' }, reqOrigin);
    }
    const id = reqPath.split('/api/admin/feedback/')[1];
    const item = store.feedbackList.find((f) => f.id === id);
    if (!item) {
      return jsonResponse(404, { error: 'Feedback item not found.' }, reqOrigin);
    }
    if (body.status === 'new' || body.status === 'reviewed') {
      item.status = body.status;
    }
    saveStore();
    return jsonResponse(200, { success: true, item }, reqOrigin);
  }

  if (method === 'DELETE' && reqPath.startsWith('/api/admin/feedback/')) {
    if (!tokenUser || tokenUser.role !== 'admin') {
      return jsonResponse(403, { error: 'Access denied: Administrator privileges required.' }, reqOrigin);
    }
    const id = reqPath.split('/api/admin/feedback/')[1];
    store.feedbackList = store.feedbackList.filter((f) => f.id !== id);
    saveStore();
    return jsonResponse(200, { success: true }, reqOrigin);
  }

  // --- 7. Public Site Config: GET /api/site-config ---
  if (method === 'GET' && reqPath === '/api/site-config') {
    return jsonResponse(200, store.siteConfig, reqOrigin);
  }

  // --- 8. Protected Admin: POST /api/admin/site-config ---
  if (method === 'POST' && reqPath === '/api/admin/site-config') {
    if (!tokenUser || tokenUser.role !== 'admin') {
      return jsonResponse(403, { error: 'Access denied: Administrator privileges required.' }, reqOrigin);
    }
    const { announcementEnabled, announcementText, brandTagline, creatorName, creatorHub } = body;
    if (typeof announcementEnabled === 'boolean') store.siteConfig.announcementEnabled = announcementEnabled;
    if (typeof announcementText === 'string') store.siteConfig.announcementText = announcementText.trim().slice(0, 300);
    if (typeof brandTagline === 'string') store.siteConfig.brandTagline = brandTagline.trim().slice(0, 120);
    if (typeof creatorName === 'string') store.siteConfig.creatorName = creatorName.trim().slice(0, 80);
    if (typeof creatorHub === 'string') store.siteConfig.creatorHub = creatorHub.trim().slice(0, 80);

    saveStore();
    return jsonResponse(200, { success: true, siteConfig: store.siteConfig }, reqOrigin);
  }

  // --- 9. Protected User Work: GET / POST / DELETE /api/user/work ---
  if (reqPath === '/api/user/work') {
    if (!tokenUser) {
      return jsonResponse(401, { error: 'Authentication required.' }, reqOrigin);
    }
    if (method === 'GET') {
      const items = store.userWorkList.filter((w) => w.userId === tokenUser!.userId);
      return jsonResponse(200, { items }, reqOrigin);
    }
    if (method === 'POST') {
      const { type, title, content } = body;
      if (!title || typeof title !== 'string') {
        return jsonResponse(400, { error: 'Title is required.' }, reqOrigin);
      }
      const newItem: ServerWorkItem = {
        id: 'work-' + Date.now().toString(36),
        userId: tokenUser.userId,
        type: typeof type === 'string' ? type.slice(0, 40) : 'note',
        title: title.trim().slice(0, 120),
        content: typeof content === 'string' ? content.slice(0, 10000) : '',
        timestamp: new Date().toISOString(),
      };
      store.userWorkList.unshift(newItem);
      saveStore();
      return jsonResponse(201, { item: newItem }, reqOrigin);
    }
  }

  if (method === 'DELETE' && reqPath.startsWith('/api/user/work/')) {
    if (!tokenUser) {
      return jsonResponse(401, { error: 'Authentication required.' }, reqOrigin);
    }
    const workId = reqPath.split('/api/user/work/')[1];
    store.userWorkList = store.userWorkList.filter(
      (w) => !(w.id === workId && w.userId === tokenUser!.userId)
    );
    saveStore();
    return jsonResponse(200, { success: true }, reqOrigin);
  }

  // --- 10. POST /api/ai/chat ---
  if (method === 'POST' && reqPath === '/api/ai/chat') {
    if (!checkRateLimit(`ai-chat:${clientIp}`, 20, 60000)) {
      return jsonResponse(429, { error: 'Too many requests. Please wait a minute.' }, reqOrigin);
    }
    const reply = `### 🤖 HPS Tools Assistant\nI can help you convert PDF/Word/PowerPoint/Images, change image backgrounds, resize pictures, create passport photos, calculate loans, or generate passwords!\n\nOpen any tool from the catalog or attach a file directly in the drawer.`;
    return jsonResponse(200, { reply }, reqOrigin);
  }

  return jsonResponse(
    404,
    {
      error: `API endpoint ${method} ${reqPath} not found.`,
      availableEndpoints: [
        'POST /api/auth/register',
        'POST /api/auth/login',
        'POST /api/auth/forgot-password',
        'GET /api/auth/verify-reset-token',
        'POST /api/auth/reset-password',
        'GET /api/auth/me',
        'GET /api/admin/status',
        'POST /api/admin/claim',
        'POST /api/feedback',
        'GET /api/site-config',
      ],
    },
    reqOrigin
  );
};
