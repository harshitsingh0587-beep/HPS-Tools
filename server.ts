import express, { Request, Response, NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import path from 'path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import dotenv from 'dotenv';
import { GoogleGenAI } from '@google/genai';
import nodemailer from 'nodemailer';

dotenv.config();

const app = express();
const PORT = 3000;
const HOST = '0.0.0.0';

// Gemini AI client initialization (server-side only)
const geminiApiKey = process.env.GEMINI_API_KEY;
let aiClient: GoogleGenAI | null = null;
if (geminiApiKey) {
  aiClient = new GoogleGenAI({
    apiKey: geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

app.use(express.json({ limit: '1mb' }));

// Secret key for cryptographic session tokens (from env or secure runtime random)
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const ENV_ADMIN_PASSWORD = process.env.ADMIN_PASSWORD ? process.env.ADMIN_PASSWORD.trim() : '';
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'admin@hpstools.com').trim().toLowerCase();

// Gmail / SMTP Email Delivery Configuration
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_HOST =
  process.env.SMTP_HOST ||
  (SMTP_USER && SMTP_USER.toLowerCase().endsWith('@gmail.com') ? 'smtp.gmail.com' : undefined);
const SMTP_PORT = parseInt(process.env.SMTP_PORT || '587', 10);
const SMTP_SECURE = process.env.SMTP_SECURE === 'true' || SMTP_PORT === 465;
const SMTP_FROM =
  process.env.SMTP_FROM ||
  (SMTP_USER ? `HPS Tools Security <${SMTP_USER}>` : 'HPS Tools Security <security@hpstools.com>');
const isEmailConfigured = Boolean(SMTP_HOST && SMTP_USER && SMTP_PASS);

let mailTransporter: ReturnType<typeof nodemailer.createTransport> | null = null;
if (isEmailConfigured) {
  try {
    mailTransporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_SECURE,
      auth: {
        user: SMTP_USER,
        pass: SMTP_PASS,
      },
    });
  } catch (err) {
    console.warn('Failed to initialize nodemailer transporter:', err);
  }
}

// In-memory data store
interface ServerUser {
  id: string;
  email: string;
  name: string;
  passwordHash: string;
  role: 'admin' | 'user';
  createdAt: string;
}

interface PasswordResetToken {
  token: string;
  email: string;
  expiresAt: number;
  used: boolean;
  createdAt: number;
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

// Salted scrypt password hashing + constant-time verification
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

const users: Map<string, ServerUser> = new Map();
let adminConfigured = false;
let configuredAdminEmail = ADMIN_EMAIL;

// Initialize Admin from environment variable only (no hardcoded fallback password)
if (ENV_ADMIN_PASSWORD) {
  const adminUser: ServerUser = {
    id: 'usr-admin-1',
    email: ADMIN_EMAIL,
    name: 'Harshit',
    passwordHash: hashPassword(ENV_ADMIN_PASSWORD),
    role: 'admin',
    createdAt: new Date().toISOString(),
  };
  users.set(ADMIN_EMAIL, adminUser);
  adminConfigured = true;
}

const resetTokens: Map<string, PasswordResetToken> = new Map();
const feedbackList: ServerFeedback[] = [];
const userWorkList: ServerWorkItem[] = [];

let siteConfig = {
  announcementEnabled: false,
  announcementText: '',
  announcementType: 'info',
  maintenanceMode: false,
  brandTagline: 'Simple Tools. One Place.',
  creatorName: 'Harshit',
  creatorHub: 'harshit.hub',
};

// Sliding Window Rate Limiter
const rateLimitMap = new Map<string, { count: number; resetTime: number }>();
function rateLimiter(limit: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const bucketKey = `${req.path}:${ip}`;
    const now = Date.now();
    const entry = rateLimitMap.get(bucketKey);
    if (!entry || now > entry.resetTime) {
      rateLimitMap.set(bucketKey, { count: 1, resetTime: now + windowMs });
      return next();
    }
    if (entry.count >= limit) {
      res.status(429).json({ error: 'Too many requests. Please wait a moment before trying again.' });
      return;
    }
    entry.count++;
    next();
  };
}

// Authentication Middleware
function authenticateUser(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }

  const token = authHeader.split(' ')[1];
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }

  (req as any).user = payload;
  next();
}

// Strict Server-Side Admin Authorization Middleware
function requireAdminRole(req: Request, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator authentication required.' });
    return;
  }

  const token = authHeader.split(' ')[1];
  const payload = verifyToken(token);
  if (!payload || payload.role !== 'admin') {
    res.status(403).json({ error: 'Access denied: You do not possess administrator authorization.' });
    return;
  }

  (req as any).user = payload;
  next();
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  if (local.length <= 2) return `${local[0]}***@${domain}`;
  return `${local[0]}${'*'.repeat(local.length - 2)}${local[local.length - 1]}@${domain}`;
}

// --- API ROUTES ---

// 0. Admin Setup Status & One-Time Claim (only active when ADMIN_PASSWORD env var is unset)
app.get('/api/admin/status', (_req: Request, res: Response) => {
  res.json({
    adminConfigured,
    adminEmail: adminConfigured ? maskEmail(configuredAdminEmail) : ADMIN_EMAIL,
  });
});

app.post('/api/admin/claim', rateLimiter(5, 60000), (req: Request, res: Response) => {
  if (adminConfigured) {
    res.status(403).json({ error: 'Administrator account is already configured. Please sign in.' });
    return;
  }

  const { email, password, name } = req.body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Administrator email and password are required.' });
    return;
  }

  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Administrator password must be between 8 and 128 characters.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes('@') || !normalizedEmail.includes('.')) {
    res.status(400).json({ error: 'Please provide a valid email address.' });
    return;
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

  users.set(normalizedEmail, adminUser);
  configuredAdminEmail = normalizedEmail;
  adminConfigured = true;

  const token = createToken(adminUser.id, adminUser.role);
  res.status(201).json({
    token,
    user: {
      id: adminUser.id,
      email: adminUser.email,
      name: adminUser.name,
      role: adminUser.role,
      joinedAt: adminUser.createdAt,
    },
  });
});

// 1. Auth: Register (Always creates standard 'user' role)
app.post('/api/auth/register', rateLimiter(10, 60000), (req: Request, res: Response) => {
  const { email, name, password } = req.body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Valid email and password are required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  if (!normalizedEmail.includes('@') || !normalizedEmail.includes('.')) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  if (password.length < 6 || password.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters long.' });
    return;
  }

  if (users.has(normalizedEmail)) {
    res.status(409).json({ error: 'An account with this email address already exists.' });
    return;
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

  users.set(normalizedEmail, newUser);
  const token = createToken(newUser.id, newUser.role);

  res.status(201).json({
    token,
    user: {
      id: newUser.id,
      email: newUser.email,
      name: newUser.name,
      role: newUser.role,
      joinedAt: newUser.createdAt,
    },
  });
});

// 2. Auth: Login (Rate limited: 5 attempts per minute)
app.post('/api/auth/login', rateLimiter(5, 60000), (req: Request, res: Response) => {
  const { email, password } = req.body;
  if (!email || !password || typeof email !== 'string' || typeof password !== 'string') {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  if (password.length > 128) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const user = users.get(normalizedEmail);

  if (!user || !verifyPassword(password, user.passwordHash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const token = createToken(user.id, user.role);
  res.json({
    token,
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      joinedAt: user.createdAt,
    },
  });
});

// 2a. Auth: Forgot Password (Rate limited: 5 requests per 15 minutes; never leaks tokens in HTTP response)
app.post('/api/auth/forgot-password', rateLimiter(5, 15 * 60000), async (req: Request, res: Response) => {
  const { email } = req.body;
  if (!email || typeof email !== 'string') {
    res.status(400).json({ error: 'A valid email address is required.' });
    return;
  }

  const normalizedEmail = email.trim().toLowerCase();
  const existingUser = users.get(normalizedEmail);

  let emailDelivered = false;

  if (existingUser) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + 60 * 60 * 1000;

    for (const [key, val] of resetTokens.entries()) {
      if (val.email === normalizedEmail) {
        resetTokens.delete(key);
      }
    }

    resetTokens.set(token, {
      token,
      email: normalizedEmail,
      expiresAt,
      used: false,
      createdAt: Date.now(),
    });

    const host = req.get('host') || 'localhost:3000';
    const protocol = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
    const resetUrl = `${protocol}://${host}/reset-password?token=${token}`;

    if (mailTransporter && isEmailConfigured) {
      try {
        const safeName = escapeHtml(existingUser.name);
        await mailTransporter.sendMail({
          from: SMTP_FROM,
          to: normalizedEmail,
          subject: 'Reset your HPS Tools password',
          text: `Hello ${existingUser.name},\n\nA password reset request was received for your HPS Tools account.\n\nClick the link below to choose a new password:\n${resetUrl}\n\nThis link will expire in 1 hour and can only be used once.\nIf you did not make this request, you can safely ignore this email.\n\n— HPS Tools Team`,
          html: `
            <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; max-width: 540px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 12px; background: #ffffff;">
              <h2 style="color: #0f172a; margin-top: 0;">Reset Your Password</h2>
              <p style="color: #475569; font-size: 14px; line-height: 1.5;">Hello <strong>${safeName}</strong>,</p>
              <p style="color: #475569; font-size: 14px; line-height: 1.5;">A password reset request was made for your HPS Tools account. Click the button below to set a new password:</p>
              <div style="margin: 24px 0;">
                <a href="${resetUrl}" style="background-color: #2563eb; color: #ffffff; padding: 12px 24px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block;">Reset Password</a>
              </div>
              <p style="color: #64748b; font-size: 12px; line-height: 1.4;">This link will expire in <strong>1 hour</strong> and can only be used once.</p>
              <p style="color: #94a3b8; font-size: 11px; margin-top: 24px; border-top: 1px solid #f1f5f9; padding-top: 12px;">If you did not request a password reset, you can safely ignore this email.</p>
            </div>
          `,
        });
        emailDelivered = true;
        console.log(`[HPS Security] Password reset email dispatched to ${normalizedEmail}`);
      } catch (sendErr) {
        console.error('[HPS Security] Failed to deliver password reset email via SMTP:', sendErr);
      }
    } else {
      console.log(`[HPS Security] SMTP not configured; password reset link not emailed for ${maskEmail(normalizedEmail)}.`);
    }
  }

  // Generic enumeration-safe response; reset tokens are never exposed over HTTP
  res.status(200).json({
    success: true,
    message: isEmailConfigured
      ? 'If an account is associated with this email address, a password reset link has been sent.'
      : 'Password reset emails cannot be sent yet because server email delivery (Gmail SMTP) is not configured.',
    emailConfigured: isEmailConfigured,
    emailDelivered,
    diagnostic: !isEmailConfigured
      ? 'To send real password reset emails, configure SMTP_HOST (smtp.gmail.com), SMTP_PORT (587), SMTP_USER (your Gmail address), and SMTP_PASS (your Gmail App Password) in server environment variables.'
      : undefined,
  });
});

// 2b. Auth: Verify Password Reset Token
app.get('/api/auth/verify-reset-token', (req: Request, res: Response) => {
  const token = (req.query.token as string || '').trim();
  if (!token) {
    res.status(400).json({ valid: false, error: 'Password reset token is required.' });
    return;
  }

  const record = resetTokens.get(token);
  if (!record) {
    res.status(400).json({ valid: false, error: 'Password reset token is invalid or has expired.' });
    return;
  }

  if (record.used) {
    res.status(400).json({ valid: false, error: 'This password reset link has already been used. Please request a new one.' });
    return;
  }

  if (Date.now() > record.expiresAt) {
    resetTokens.delete(token);
    res.status(400).json({ valid: false, error: 'This password reset link has expired (links expire after 1 hour). Please request a new one.' });
    return;
  }

  res.json({
    valid: true,
    email: maskEmail(record.email),
  });
});

// 2c. Auth: Reset Password (Single-use token consumption; rate limited)
app.post('/api/auth/reset-password', rateLimiter(5, 15 * 60000), (req: Request, res: Response) => {
  const { token, newPassword } = req.body;
  if (!token || !newPassword || typeof token !== 'string' || typeof newPassword !== 'string') {
    res.status(400).json({ error: 'Valid reset token and new password are required.' });
    return;
  }

  const record = resetTokens.get(token.trim());
  if (!record || record.used || Date.now() > record.expiresAt) {
    res.status(400).json({ error: 'Password reset token is invalid, expired, or has already been used.' });
    return;
  }

  if (newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be between 6 and 128 characters long.' });
    return;
  }

  const user = users.get(record.email);
  if (!user) {
    res.status(400).json({ error: 'User account associated with this token was not found.' });
    return;
  }

  user.passwordHash = hashPassword(newPassword);
  record.used = true;
  resetTokens.delete(token.trim());

  res.json({
    success: true,
    message: 'Your password has been successfully reset. You may now sign in with your new password.',
  });
});

// 3. Auth: Current user verification
app.get('/api/auth/me', authenticateUser, (req: Request, res: Response) => {
  const tokenPayload = (req as any).user;
  let foundUser: ServerUser | undefined;
  for (const u of users.values()) {
    if (u.id === tokenPayload.userId) {
      foundUser = u;
      break;
    }
  }

  if (!foundUser) {
    res.status(404).json({ error: 'User record not found.' });
    return;
  }

  res.json({
    user: {
      id: foundUser.id,
      email: foundUser.email,
      name: foundUser.name,
      role: foundUser.role,
      joinedAt: foundUser.createdAt,
    },
  });
});

// 4. Public Feedback: Submit genuine feedback (rate limited)
app.post('/api/feedback', rateLimiter(10, 60000), (req: Request, res: Response) => {
  const { userName, userEmail, rating, category, comment } = req.body;
  if (!comment || typeof comment !== 'string' || comment.trim().length === 0) {
    res.status(400).json({ error: 'Comment is required.' });
    return;
  }

  const numRating = Number(rating);
  if (isNaN(numRating) || numRating < 1 || numRating > 5) {
    res.status(400).json({ error: 'Rating must be an integer between 1 and 5.' });
    return;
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

  feedbackList.unshift(newFeedback);
  res.status(201).json({ success: true, feedback: newFeedback });
});

// 5. Protected Admin: Get feedback list
app.get('/api/admin/feedback', requireAdminRole, (_req: Request, res: Response) => {
  res.json({ feedbackList });
});

// 6. Protected Admin: Update feedback status
app.patch('/api/admin/feedback/:id', requireAdminRole, (req: Request, res: Response) => {
  const { id } = req.params;
  const { status } = req.body;
  const item = feedbackList.find((f) => f.id === id);
  if (!item) {
    res.status(404).json({ error: 'Feedback item not found.' });
    return;
  }
  if (status === 'new' || status === 'reviewed') {
    item.status = status;
  }
  res.json({ success: true, item });
});

// 7. Protected Admin: Delete feedback
app.delete('/api/admin/feedback/:id', requireAdminRole, (req: Request, res: Response) => {
  const { id } = req.params;
  const idx = feedbackList.findIndex((f) => f.id === id);
  if (idx >= 0) {
    feedbackList.splice(idx, 1);
  }
  res.json({ success: true });
});

// 8. Public Site Config: Get public announcement & tagline
app.get('/api/site-config', (_req: Request, res: Response) => {
  res.json({
    announcementEnabled: siteConfig.announcementEnabled,
    announcementText: siteConfig.announcementText,
    brandTagline: siteConfig.brandTagline,
    creatorName: siteConfig.creatorName,
    creatorHub: siteConfig.creatorHub,
  });
});

// 9. Protected Admin: Update Site Config
app.post('/api/admin/site-config', requireAdminRole, (req: Request, res: Response) => {
  const { announcementEnabled, announcementText, brandTagline, creatorName, creatorHub } = req.body;
  if (typeof announcementEnabled === 'boolean') siteConfig.announcementEnabled = announcementEnabled;
  if (typeof announcementText === 'string') siteConfig.announcementText = announcementText.trim().slice(0, 300);
  if (typeof brandTagline === 'string') siteConfig.brandTagline = brandTagline.trim().slice(0, 120);
  if (typeof creatorName === 'string') siteConfig.creatorName = creatorName.trim().slice(0, 80);
  if (typeof creatorHub === 'string') siteConfig.creatorHub = creatorHub.trim().slice(0, 80);

  res.json({ success: true, siteConfig });
});

// 10. Protected User Work storage
app.get('/api/user/work', authenticateUser, (req: Request, res: Response) => {
  const userId = (req as any).user.userId;
  const items = userWorkList.filter((w) => w.userId === userId);
  res.json({ items });
});

app.post('/api/user/work', authenticateUser, (req: Request, res: Response) => {
  const userId = (req as any).user.userId;
  const { type, title, content } = req.body;
  if (!title || typeof title !== 'string') {
    res.status(400).json({ error: 'Title is required' });
    return;
  }

  const newItem: ServerWorkItem = {
    id: 'work-' + Date.now().toString(36),
    userId,
    type: typeof type === 'string' ? type.slice(0, 40) : 'note',
    title: title.trim().slice(0, 120),
    content: typeof content === 'string' ? content.slice(0, 10000) : '',
    timestamp: new Date().toISOString(),
  };

  userWorkList.unshift(newItem);
  res.status(201).json({ item: newItem });
});

app.delete('/api/user/work/:id', authenticateUser, (req: Request, res: Response) => {
  const userId = (req as any).user.userId;
  const { id } = req.params;
  const idx = userWorkList.findIndex((w) => w.id === id && w.userId === userId);
  if (idx >= 0) {
    userWorkList.splice(idx, 1);
  }
  res.json({ success: true });
});

// 11. Public source archives removed; check non-public path only if admin explicitly provides one
app.get('/api/download/project-zip', requireAdminRole, (_req: Request, res: Response) => {
  const privateZip = path.resolve('.private/hps-tools-project.zip');
  if (!fs.existsSync(privateZip)) {
    res.status(404).json({ error: 'Public source archive distribution is disabled. Access source via GitHub or AI Studio.' });
    return;
  }
  res.download(privateZip, 'hps-tools-project.zip');
});

app.get('/api/download/project-tar', requireAdminRole, (_req: Request, res: Response) => {
  const privateTar = path.resolve('.private/hps-tools-project.tar.gz');
  if (!fs.existsSync(privateTar)) {
    res.status(404).json({ error: 'Public source archive distribution is disabled. Access source via GitHub or AI Studio.' });
    return;
  }
  res.download(privateTar, 'hps-tools-project.tar.gz');
});

// Helper for intelligent intent recognition when offline or API key is not ready
function generateSmartFallbackReply(userMsg: string): string {
  const lower = userMsg.toLowerCase().trim();

  if (lower.includes('background') || lower.includes('bg color') || lower.includes('remove background') || lower.includes('change background')) {
    return `### 🎨 Image Background Colour Changer\nI can help you change or replace the background color of any photo while preserving the subject!\n- **Presets & Custom Color:** Pick from studio presets (White, Slate, Navy, Mint, Crimson, Sky Blue, Transparent) or use the custom color picker.\n- **Precision Controls:** Adjust color tolerance and edge feathering for clean edges.\n- **Formats:** Download results in JPG or PNG format.\n- Open the **Image Background Colour Changer** (/tools/image-background-changer) to begin!`;
  }

  if (lower.includes('pdf to image') || lower.includes('pdf to png') || lower.includes('pdf to jpg') || (lower.includes('convert') && lower.includes('pdf'))) {
    return `### 📄 Convert PDF to Image\nI can help you convert your PDF documents into high-resolution PNG or JPG images!
- **How to do it directly:** Attach your PDF file right here in this assistant, or open the **PDF to Image Tool** (/tools/pdf-to-image).
- **Quality:** Renders every page using Mozilla pdfjs-dist locally in your browser.
- **Privacy:** 100% processed inside your browser.`;
  }

  if (lower.includes('jpg to png') || lower.includes('png to jpg') || (lower.includes('convert') && lower.includes('image'))) {
    return `### 🖼️ Image Format Converter\nI can transcode images instantly:
- **JPG to PNG:** Preserves visual detail and produces lossless PNG output.
- **PNG to JPG:** Applies clean white background fill and adjustable JPEG compression.
- Attach your image right here or open **JPG to PNG** (/tools/jpg-to-png).`;
  }

  if (lower.includes('passport') || lower.includes('photo')) {
    return `### 📷 Passport Photo Maker\nCreate compliant passport photos right in your browser:
- **Dimensions:** Standard 2×2 inches (51×51 mm), 35×45 mm, and printable sheet grids.
- **Features:** Live zoom, pan, alignment guide, and solid background options.
- Launch the **Passport Photo Maker** (/tools/passport-photo-maker) to begin!`;
  }

  if (lower.includes('loan') || lower.includes('emi') || lower.includes('mortgage') || lower.includes('interest')) {
    return `### 📊 Loan & EMI Calculator\nPlan your loan repayments accurately:
- Calculates Monthly EMI, Total Interest Payable, and Total Repayment amount.
- Provides a full amortization breakdown.
- Open the **Loan Calculator** (/tools/loan-calculator) to calculate your loan.`;
  }

  if (lower.includes('age') || lower.includes('dob') || lower.includes('birthday') || lower.includes('born')) {
    return `### 🎂 Date of Birth Calculator\nCalculate exact age down to the day:
- Computes exact years, months, weeks, days, and next birthday countdown.
- Open the **Date of Birth Calculator** (/tools/dob-calculator) to check.`;
  }

  if (lower.includes('password') || lower.includes('generate')) {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*()_+';
    let pwd = '';
    const randBytes = crypto.randomBytes(16);
    for (let i = 0; i < 16; i++) {
      pwd += chars.charAt(randBytes[i] % chars.length);
    }
    return `### 🔑 Secure Password Generator\nHere is a freshly generated 16-character password:\n\`${pwd}\`\n\nFor custom rules (length, symbols, pronounceable), open the **Password Generator** (/tools/password-generator).`;
  }

  if (lower.includes('word') || lower.includes('count') || lower.includes('character')) {
    return `### 📝 Live Word & Character Counter\nAnalyze any text instantly:
- Live word count, character count, sentence count, and reading time estimate.
- Open the **Word Counter** (/tools/word-counter) to analyze your text.`;
  }

  if (lower.includes('resize') || lower.includes('dimension') || lower.includes('scale')) {
    return `### 📐 Image Resizer\nResize your images cleanly:
- Custom width and height, aspect ratio lock, and format export.
- Open the **Image Resizer** (/tools/image-resizer) to resize your pictures.`;
  }

  return `### 👋 Welcome to HPS AI Assistant!
I am your utility assistant for **HPS Tools** (*Simple Tools. One Place.*).

How can I help today?
- **Convert PDF / Word / PowerPoint / Images** across our dedicated converters
- **Image Background Colour Changer** & **Passport Photo Maker**
- **Calculators:** Loan EMI, Date of Birth, Scientific Math, Unit Converter, Word Counter, and Password Generator

Ask a question or attach a file to convert it directly!`;
}

// 12. AI Assistant Chat Endpoint
app.post('/api/ai/chat', rateLimiter(20, 60000), async (req: Request, res: Response) => {
  const { message, history } = req.body;
  if (!message || typeof message !== 'string') {
    res.status(400).json({ error: 'Message is required.' });
    return;
  }

  const systemInstruction = `You are HPS AI Assistant, the utility assistant for HPS Tools (Simple Tools. One Place.), created by Harshit (harshit.hub).
Your purpose is to assist users and help them use all 22 tools:
- PDF to Image (/tools/pdf-to-image), Image to PDF (/tools/image-to-pdf), PDF to Word (/tools/pdf-to-word), Word to PDF (/tools/word-to-pdf), Word to Image (/tools/word-to-image), Image to Word (/tools/image-to-word), PDF to PowerPoint (/tools/pdf-to-powerpoint), PowerPoint to PDF (/tools/powerpoint-to-pdf), PowerPoint to Image (/tools/powerpoint-to-image), Image to PowerPoint (/tools/image-to-powerpoint), JPG to PNG (/tools/jpg-to-png), PNG to JPG (/tools/png-to-jpg)
- Passport Photo Maker (/tools/passport-photo-maker), Image Resizer (/tools/image-resizer), Image Background Colour Changer (/tools/image-background-changer)
- Smart Calculator (/tools/calculator), Loan Calculator (/tools/loan-calculator), DOB Calculator (/tools/dob-calculator), Unit Converter (/tools/unit-converter), Word Counter (/tools/word-counter), Password Generator (/tools/password-generator)
- Convert All Center (/tools/convert-all)

Keep answers concise, clear, and accurate.`;

  if (aiClient) {
    try {
      const contents: any[] = [];
      if (Array.isArray(history)) {
        for (const item of history.slice(-6)) {
          if (item && item.role && item.content) {
            contents.push({
              role: item.role === 'user' ? 'user' : 'model',
              parts: [{ text: String(item.content) }],
            });
          }
        }
      }
      contents.push({
        role: 'user',
        parts: [{ text: message.slice(0, 2000) }],
      });

      const geminiPromise = aiClient.models.generateContent({
        model: 'gemini-3-flash-preview',
        contents,
        config: {
          systemInstruction,
        },
      });

      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Gemini API timeout')), 3500)
      );

      const response: any = await Promise.race([geminiPromise, timeoutPromise]);
      const replyText = response.text || 'I am ready to help you with HPS Tools!';
      res.json({ reply: replyText });
      return;
    } catch (err: any) {
      console.warn('Gemini call ended (smart fallback active):', err?.message || err);
    }
  }

  const reply = generateSmartFallbackReply(message);
  res.json({ reply });
});

// --- VITE MIDDLEWARE OR STATIC PRODUCTION ---
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';

  if (isProd) {
    app.use(express.static('dist'));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve('dist/index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: process.env.DISABLE_HMR !== 'true' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, HOST, () => {
    console.log(`HPS Tools server running at http://${HOST}:${PORT}`);
  });
}

startServer();
