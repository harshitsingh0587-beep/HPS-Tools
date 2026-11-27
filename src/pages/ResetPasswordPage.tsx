import React, { useEffect, useState } from 'react';
import { Icon } from '../components/common/Icon';
import {
  verifyResetToken,
  resetPasswordWithToken,
  checkPasswordStrength,
} from '../services/auth/authService';

interface ResetPasswordPageProps {
  onNavigate: (path: string) => void;
  onOpenAuth: () => void;
}

export const ResetPasswordPage: React.FC<ResetPasswordPageProps> = ({
  onNavigate,
  onOpenAuth,
}) => {
  const [token, setToken] = useState<string>('');
  const [verifying, setVerifying] = useState<boolean>(true);
  const [tokenValid, setTokenValid] = useState<boolean>(false);
  const [maskedEmail, setMaskedEmail] = useState<string>('');
  const [tokenError, setTokenError] = useState<string>('');

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [resetComplete, setResetComplete] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const urlToken = (params.get('token') || '').trim();
    setToken(urlToken);

    if (!urlToken) {
      setVerifying(false);
      setTokenValid(false);
      setTokenError('Password reset token is missing from this URL. Please request a new reset link.');
      return;
    }

    let cancelled = false;
    verifyResetToken(urlToken).then((res) => {
      if (cancelled) return;
      setVerifying(false);
      if (res.valid) {
        setTokenValid(true);
        setMaskedEmail(res.email || '');
      } else {
        setTokenValid(false);
        setTokenError(
          res.error || 'This password reset link is invalid, expired, or has already been used.'
        );
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const strength = checkPasswordStrength(newPassword);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitError('');

    if (newPassword.length < 6) {
      setSubmitError('Password must be at least 6 characters long.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setSubmitError('Passwords do not match. Please enter the exact same password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await resetPasswordWithToken(token, newPassword);
      if (res.success) {
        setResetComplete(true);
      } else {
        setSubmitError(res.error || 'Failed to update password. Please request a new link.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-md mx-auto px-4 py-12 sm:py-16 space-y-6">
      <div className="text-center space-y-2">
        <div className="w-14 h-14 rounded-2xl bg-hps-primary/10 text-hps-primary flex items-center justify-center mx-auto">
          <Icon name={resetComplete ? 'CheckCircle2' : 'KeyRound'} size={28} />
        </div>
        <h1 className="text-2xl font-black text-hps-text tracking-tight">
          {resetComplete ? 'Password Updated' : 'Set a New Password'}
        </h1>
        <p className="text-xs text-hps-muted">
          HPS Tools Account Security • Single-Use Recovery Verification
        </p>
      </div>

      <div className="p-6 rounded-2xl border border-hps-border bg-hps-surface shadow-sm space-y-5">
        {verifying ? (
          <div className="py-8 text-center space-y-3 text-xs text-hps-muted">
            <Icon name="Loader2" size={24} className="animate-spin text-hps-primary mx-auto" />
            <p>Verifying password reset token...</p>
          </div>
        ) : resetComplete ? (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-xs text-emerald-700 dark:text-emerald-300 leading-relaxed">
              Your password has been updated and this recovery link has been permanently invalidated.
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                onClick={() => {
                  onNavigate('/');
                  onOpenAuth();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer hover:opacity-95"
                style={{ backgroundColor: 'var(--hps-primary)' }}
              >
                Sign In with New Password
              </button>
              <button
                onClick={() => onNavigate('/')}
                className="py-2.5 px-4 rounded-xl text-xs font-semibold border border-hps-border hover:bg-hps-bg text-hps-muted"
              >
                Homepage
              </button>
            </div>
          </div>
        ) : !tokenValid ? (
          <div className="space-y-4 text-center">
            <div className="p-4 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs text-rose-600 dark:text-rose-400 leading-relaxed">
              {tokenError}
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <button
                onClick={() => {
                  onNavigate('/');
                  onOpenAuth();
                }}
                className="flex-1 py-2.5 px-4 rounded-xl text-xs font-bold text-white cursor-pointer hover:opacity-95"
                style={{ backgroundColor: 'var(--hps-primary)' }}
              >
                Open Sign In / Forgot Password
              </button>
              <button
                onClick={() => onNavigate('/')}
                className="py-2.5 px-4 rounded-xl text-xs font-semibold border border-hps-border hover:bg-hps-bg text-hps-muted"
              >
                Return Home
              </button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {maskedEmail && (
              <div className="p-3 rounded-xl bg-hps-bg border border-hps-border text-xs text-hps-muted flex items-center justify-between">
                <span>Account:</span>
                <span className="font-mono font-bold text-hps-text">{maskedEmail}</span>
              </div>
            )}

            {submitError && (
              <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/25 text-xs font-medium text-rose-600 dark:text-rose-400">
                {submitError}
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="new-password-input" className="text-xs font-bold text-hps-text block">
                New Password
              </label>
              <div className="relative">
                <input
                  id="new-password-input"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={6}
                  placeholder="Enter at least 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="w-full p-2.5 pr-16 rounded-xl border border-hps-border bg-hps-bg text-xs text-hps-text focus:outline-hidden focus:ring-2 focus:ring-hps-primary/30"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11px] font-semibold text-hps-muted hover:text-hps-text"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>

              {newPassword.length > 0 && (
                <div className="pt-1 space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-hps-muted">Strength:</span>
                    <span className={`font-bold ${strength.color}`}>{strength.label}</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[1, 2, 3, 4].map((seg) => (
                      <div
                        key={seg}
                        className={`h-1 rounded-full ${
                          strength.score >= seg
                            ? strength.score >= 3
                              ? 'bg-emerald-500'
                              : strength.score === 2
                              ? 'bg-amber-500'
                              : 'bg-rose-500'
                            : 'bg-hps-border'
                        }`}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="confirm-password-input" className="text-xs font-bold text-hps-text block">
                Confirm New Password
              </label>
              <input
                id="confirm-password-input"
                type={showPassword ? 'text' : 'password'}
                required
                minLength={6}
                placeholder="Re-enter your new password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full p-2.5 rounded-xl border border-hps-border bg-hps-bg text-xs text-hps-text focus:outline-hidden focus:ring-2 focus:ring-hps-primary/30"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 rounded-xl text-xs font-bold text-white shadow-xs cursor-pointer hover:opacity-95 transition-opacity disabled:opacity-50"
              style={{ backgroundColor: 'var(--hps-primary)' }}
            >
              {submitting ? 'Updating Password...' : 'Save New Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
