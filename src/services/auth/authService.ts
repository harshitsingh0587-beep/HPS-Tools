export interface UserWorkItem {
  id: string;
  type: 'calculation' | 'loan' | 'password' | 'text' | 'conversion' | 'note';
  title: string;
  content: string;
  metadata?: Record<string, any>;
  timestamp: string;
}

export interface UserProfile {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'user';
  avatarInitials: string;
  savedWork: UserWorkItem[];
  joinedAt: string;
}

const USERS_STORAGE_KEY = 'hps_users_database';
const CURRENT_USER_KEY = 'hps_current_user_session';
const LEGACY_AUTH_TOKEN_KEY = 'hps_auth_token';

// Keep active bearer token in memory only (never persist bearer tokens in localStorage)
let inMemoryAuthToken: string | null = null;

try {
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
  }
} catch {
  // Ignore SSR / test env without localStorage
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

export function getAllUsers(): UserProfile[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(USERS_STORAGE_KEY);
    if (raw) {
      const users: UserProfile[] = JSON.parse(raw);
      if (Array.isArray(users)) {
        return users.map(({ ...u }: any) => {
          delete u.passwordHash;
          return u as UserProfile;
        });
      }
    }
  } catch (e) {
    console.error('Failed to read users cache', e);
  }
  return [];
}

export function getCurrentUser(): UserProfile | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    // If no active bearer token in memory, an admin profile stored in localStorage must NOT grant automatic dashboard entry
    const raw = localStorage.getItem(CURRENT_USER_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      delete parsed.passwordHash;
      if (parsed?.role === 'admin' && !inMemoryAuthToken) {
        return null;
      }
      return parsed;
    }
  } catch (e) {
    console.error('Failed to read current session', e);
  }
  return null;
}

export function saveSession(user: UserProfile | null, token?: string): void {
  try {
    if (user) {
      const cleanUser: UserProfile = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatarInitials: user.avatarInitials,
        savedWork: Array.isArray(user.savedWork) ? user.savedWork : [],
        joinedAt: user.joinedAt,
      };
      if (token) {
        inMemoryAuthToken = token;
      }
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
        localStorage.setItem(CURRENT_USER_KEY, JSON.stringify(cleanUser));
        const all = getAllUsers();
        const idx = all.findIndex((u) => u.id === cleanUser.id);
        if (idx >= 0) {
          all[idx] = cleanUser;
        } else {
          all.push(cleanUser);
        }
        localStorage.setItem(USERS_STORAGE_KEY, JSON.stringify(all));
      }
    } else {
      inMemoryAuthToken = null;
      if (typeof localStorage !== 'undefined') {
        localStorage.removeItem(CURRENT_USER_KEY);
        localStorage.removeItem(LEGACY_AUTH_TOKEN_KEY);
      }
    }
  } catch (err) {
    console.error('Error saving session', err);
  }
}

interface SafeApiResponse<T = any> {
  ok: boolean;
  status: number;
  data?: T;
  isHtml?: boolean;
  error?: string;
}

export async function hashPasswordClient(password: string): Promise<string> {
  if (typeof crypto !== 'undefined' && crypto.subtle) {
    try {
      const encoder = new TextEncoder();
      const data = encoder.encode(password + ':hps_secure_salt_2026');
      const hashBuffer = await crypto.subtle.digest('SHA-256', data);
      return Array.from(new Uint8Array(hashBuffer))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
    } catch {
      // Fallback
    }
  }
  let hash = 0;
  for (let i = 0; i < password.length; i++) {
    hash = (hash << 5) - hash + password.charCodeAt(i);
    hash |= 0;
  }
  return 'hps-hash-' + Math.abs(hash).toString(16);
}

/**
 * Safely fetches JSON without throwing SyntaxError on HTML SPA fallback pages.
 */
export async function requestApiJson<T = any>(
  url: string,
  options: RequestInit = {}
): Promise<SafeApiResponse<T>> {
  try {
    const res = await fetch(url, options);
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const rawText = await res.text();

    const trimmed = rawText.trim();
    const isHtml =
      contentType.includes('text/html') ||
      trimmed.startsWith('<!DOCTYPE') ||
      trimmed.startsWith('<!doctype') ||
      trimmed.startsWith('<html') ||
      trimmed.startsWith('<head');

    if (isHtml) {
      return {
        ok: false,
        status: res.status,
        isHtml: true,
        error: `Server endpoint returned HTML content (${res.status} ${res.statusText || 'OK'}). The API route may be rewritten by static hosting.`,
      };
    }

    try {
      const data = trimmed ? JSON.parse(trimmed) : {};
      if (!res.ok) {
        return {
          ok: false,
          status: res.status,
          data,
          error: data.error || `Server responded with status ${res.status}`,
        };
      }
      return {
        ok: true,
        status: res.status,
        data,
      };
    } catch {
      return {
        ok: false,
        status: res.status,
        error: 'The server response was not valid JSON.',
      };
    }
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.message || 'Network connection failed.',
    };
  }
}

async function callApiWithNetlifyFallback<T = any>(
  apiPath: string,
  options: RequestInit = {}
): Promise<SafeApiResponse<T>> {
  let res = await requestApiJson<T>(`/api${apiPath}`, options);
  if (res.isHtml || res.status === 404) {
    res = await requestApiJson<T>(`/.netlify/functions/api${apiPath}`, options);
  }
  return res;
}

/**
 * Queries whether the site administrator account has been configured via env or owner claim.
 */
export async function getAdminStatus(): Promise<{
  adminConfigured: boolean;
  adminEmail?: string;
  error?: string;
}> {
  const res = await callApiWithNetlifyFallback<{ adminConfigured: boolean; adminEmail?: string }>(
    '/admin/status'
  );
  if (res.ok && res.data) {
    return {
      adminConfigured: Boolean(res.data.adminConfigured),
      adminEmail: res.data.adminEmail,
    };
  }
  return {
    adminConfigured: true,
    error: res.error || 'Could not reach admin status endpoint.',
  };
}

/**
 * Performs one-time owner admin setup when ADMIN_PASSWORD is not configured in env.
 */
export async function claimAdminAccess(
  email: string,
  password: string,
  name = 'Harshit'
): Promise<{ success: boolean; user?: UserProfile; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Email and administrator password are required.' };
  }
  if (password.length < 8) {
    return { success: false, error: 'Administrator password must be at least 8 characters long.' };
  }

  const res = await callApiWithNetlifyFallback<{ token: string; user: any }>('/admin/claim', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail, password, name }),
  });

  if (res.ok && res.data?.user && res.data?.token) {
    const user: UserProfile = {
      id: res.data.user.id,
      name: res.data.user.name,
      email: res.data.user.email,
      role: 'admin',
      avatarInitials: res.data.user.name.slice(0, 2).toUpperCase(),
      savedWork: [],
      joinedAt: res.data.user.joinedAt || new Date().toISOString(),
    };
    saveSession(user, res.data.token);
    return { success: true, user };
  }

  return {
    success: false,
    error: res.error || 'Unable to complete administrator setup.',
  };
}

/**
 * Server-side login with real credential validation
 */
export async function loginWithServer(
  email: string,
  password: string
): Promise<{ success: boolean; user?: UserProfile; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { success: false, error: 'Email and password are required.' };
  }

  const apiRes = await callApiWithNetlifyFallback<{ token: string; user: any }>('/auth/login', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail, password }),
  });

  if (apiRes.ok && apiRes.data?.user && apiRes.data?.token) {
    const user: UserProfile = {
      id: apiRes.data.user.id,
      name: apiRes.data.user.name,
      email: apiRes.data.user.email,
      role: apiRes.data.user.role,
      avatarInitials: apiRes.data.user.name.slice(0, 2).toUpperCase(),
      savedWork: [],
      joinedAt: apiRes.data.user.joinedAt || new Date().toISOString(),
    };

    saveSession(user, apiRes.data.token);

    try {
      const workRes = await callApiWithNetlifyFallback<{ items: UserWorkItem[] }>('/user/work', {
        headers: { Authorization: `Bearer ${apiRes.data.token}` },
      });
      if (workRes.ok && Array.isArray(workRes.data?.items)) {
        user.savedWork = workRes.data.items;
        saveSession(user, apiRes.data.token);
      }
    } catch {
      // Non-blocking
    }

    return { success: true, user };
  }

  return {
    success: false,
    error:
      apiRes.error ||
      'Authentication service is unreachable. Please verify your backend API or Netlify Functions deployment.',
  };
}

/**
 * Server-side registration returning strict 'user' role and HTTP 201 JSON
 */
export async function registerWithServer(
  email: string,
  name: string,
  password: string
): Promise<{ success: boolean; user?: UserProfile; error?: string }> {
  const cleanEmail = email.trim().toLowerCase();
  const cleanName = name.trim() || cleanEmail.split('@')[0];

  if (!cleanEmail || !password) {
    return { success: false, error: 'Email and password are required.' };
  }
  if (!cleanEmail.includes('@') || !cleanEmail.includes('.')) {
    return { success: false, error: 'Please enter a valid email address.' };
  }
  if (password.length < 6) {
    return { success: false, error: 'Password must be at least 6 characters long.' };
  }

  const apiRes = await callApiWithNetlifyFallback<{ token: string; user: any }>('/auth/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail, name: cleanName, password }),
  });

  if (apiRes.ok && apiRes.data?.user && apiRes.data?.token) {
    const user: UserProfile = {
      id: apiRes.data.user.id,
      name: apiRes.data.user.name,
      email: apiRes.data.user.email,
      role: 'user',
      avatarInitials: apiRes.data.user.name.slice(0, 2).toUpperCase(),
      savedWork: [],
      joinedAt: apiRes.data.user.joinedAt || new Date().toISOString(),
    };

    saveSession(user, apiRes.data.token);
    return { success: true, user };
  }

  return {
    success: false,
    error:
      apiRes.error ||
      'Registration service is unreachable. Please verify your backend API or Netlify Functions deployment.',
  };
}

export function signOutUser(): void {
  saveSession(null);
}

export function saveUserWork(item: Omit<UserWorkItem, 'id' | 'timestamp'>): UserWorkItem {
  const currentUser = getCurrentUser();
  const newItem: UserWorkItem = {
    ...item,
    id: 'work-' + Date.now().toString(36) + '-' + Math.random().toString(36).substring(2, 5),
    timestamp: new Date().toISOString(),
  };

  if (currentUser) {
    const updatedUser: UserProfile = {
      ...currentUser,
      savedWork: [newItem, ...currentUser.savedWork],
    };
    saveSession(updatedUser);

    const token = getAuthToken();
    if (token) {
      callApiWithNetlifyFallback('/user/work', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          type: item.type,
          title: item.title,
          content: item.content,
        }),
      }).catch(() => {});
    }
  }

  return newItem;
}

export function deleteUserWork(workId: string): void {
  const currentUser = getCurrentUser();
  if (!currentUser) return;

  const updatedUser: UserProfile = {
    ...currentUser,
    savedWork: currentUser.savedWork.filter((w) => w.id !== workId),
  };

  saveSession(updatedUser);

  const token = getAuthToken();
  if (token) {
    callApiWithNetlifyFallback(`/user/work/${encodeURIComponent(workId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${token}` },
    }).catch(() => {});
  }
}

export interface PasswordStrengthResult {
  score: number;
  label: 'Too Weak' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  color: string;
  passed: {
    length: boolean;
    hasUpper: boolean;
    hasLower: boolean;
    hasNumber: boolean;
    hasSymbol: boolean;
  };
}

export function checkPasswordStrength(password: string): PasswordStrengthResult {
  const passed = {
    length: password.length >= 6,
    hasUpper: /[A-Z]/.test(password),
    hasLower: /[a-z]/.test(password),
    hasNumber: /[0-9]/.test(password),
    hasSymbol: /[^A-Za-z0-9]/.test(password),
  };

  let score = 0;
  if (password.length >= 6) score++;
  if (password.length >= 8) score++;
  if (passed.hasUpper && passed.hasLower) score++;
  if (passed.hasNumber || passed.hasSymbol) score++;

  const labels: Record<number, { label: PasswordStrengthResult['label']; color: string }> = {
    0: { label: 'Too Weak', color: 'text-rose-500' },
    1: { label: 'Weak', color: 'text-rose-500' },
    2: { label: 'Fair', color: 'text-amber-500' },
    3: { label: 'Good', color: 'text-emerald-500' },
    4: { label: 'Strong', color: 'text-emerald-600' },
  };

  return {
    score,
    label: labels[score]?.label || 'Fair',
    color: labels[score]?.color || 'text-amber-500',
    passed,
  };
}

/**
 * Request password recovery email without revealing whether the email exists.
 */
export async function requestPasswordReset(email: string): Promise<{
  success: boolean;
  message: string;
  emailConfigured?: boolean;
  emailDelivered?: boolean;
  diagnostic?: string;
  error?: string;
}> {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !cleanEmail.includes('@') || !cleanEmail.includes('.')) {
    return {
      success: false,
      message: '',
      error: 'Please enter a valid email address.',
    };
  }

  const apiRes = await callApiWithNetlifyFallback<{
    success: boolean;
    message: string;
    emailConfigured?: boolean;
    emailDelivered?: boolean;
    diagnostic?: string;
  }>('/auth/forgot-password', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: cleanEmail }),
  });

  if (apiRes.ok && apiRes.data?.success) {
    return {
      success: true,
      message: apiRes.data.message,
      emailConfigured: apiRes.data.emailConfigured,
      emailDelivered: apiRes.data.emailDelivered,
      diagnostic: apiRes.data.diagnostic,
    };
  }

  return {
    success: false,
    message: '',
    error:
      apiRes.error ||
      'Password reset endpoint is unreachable. Ensure the backend API / Netlify function is deployed.',
  };
}

/**
 * Verify validity of a single-use password reset token with backend
 */
export async function verifyResetToken(token: string): Promise<{
  valid: boolean;
  email?: string;
  error?: string;
}> {
  const cleanToken = token.trim();
  if (!cleanToken) {
    return { valid: false, error: 'Password reset token is missing.' };
  }

  const apiRes = await callApiWithNetlifyFallback<{ valid: boolean; email?: string; error?: string }>(
    `/auth/verify-reset-token?token=${encodeURIComponent(cleanToken)}`
  );

  if (apiRes.ok && apiRes.data?.valid) {
    return { valid: true, email: apiRes.data.email };
  }

  return {
    valid: false,
    error:
      apiRes.error ||
      'Password reset link is invalid, expired, or has already been used. Please request a new link.',
  };
}

/**
 * Reset password with single-use token on server
 */
export async function resetPasswordWithToken(
  token: string,
  newPassword: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  const cleanToken = token.trim();
  if (!cleanToken || !newPassword) {
    return { success: false, error: 'Reset token and new password are required.' };
  }
  if (newPassword.length < 6) {
    return { success: false, error: 'New password must be at least 6 characters long.' };
  }

  const apiRes = await callApiWithNetlifyFallback<{ success: boolean; message?: string; error?: string }>(
    '/auth/reset-password',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: cleanToken, newPassword }),
    }
  );

  if (apiRes.ok && apiRes.data?.success) {
    return {
      success: true,
      message: apiRes.data.message || 'Your password has been successfully updated.',
    };
  }

  return {
    success: false,
    error:
      apiRes.error ||
      'Password reset link is invalid, expired, or has already been used.',
  };
}
