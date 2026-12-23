import { useEffect, useState, type FormEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { KeyRound, Lock, ShieldCheck, X } from 'lucide-react';

interface AdminLoginModalProps {
  open: boolean;
  onClose: () => void;
  onAuthenticated: (token: string, email: string) => void;
  onAuthError?: (kind: 'invalid' | 'timeout') => void;
  onRetryAttempt?: () => void;
}

const ADMIN_PASSCODE_TIMEOUT_MS = 120_000;

export function AdminLoginModal({
  open,
  onClose,
  onAuthenticated,
  onAuthError,
  onRetryAttempt,
}: AdminLoginModalProps) {
  const [mode, setMode] = useState<'passcode' | 'recovery'>('passcode');
  const [passcode, setPasscode] = useState('');
  const [recoverySecret, setRecoverySecret] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [recoverySecretConfigured, setRecoverySecretConfigured] = useState<boolean | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
    let cancelled = false;
    fetch('/api/admin/recovery-status', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && typeof (data?.configured ?? data?.recoverySecretConfigured) === 'boolean') {
          setRecoverySecretConfigured(Boolean(data?.configured ?? data?.recoverySecretConfigured));
        }
      })
      .catch(() => {
        if (!cancelled) setRecoverySecretConfigured(null);
      });
    return () => {
      cancelled = true;
    };
  }, [open]);

  useEffect(() => {
    if (!open || submitting || mode !== 'passcode') return;
    const timerId = window.setTimeout(() => {
      setError('ERR-408: Verification timed out while awaiting passcode. Enter your passcode to retry.');
      onAuthError?.('timeout');
    }, ADMIN_PASSCODE_TIMEOUT_MS);
    return () => window.clearTimeout(timerId);
  }, [open, submitting, mode, onAuthError]);

  const handlePasscodeSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!passcode.trim()) {
      setError('ERR-401: Please enter the organizer passcode.');
      onAuthError?.('invalid');
      return;
    }

    setSubmitting(true);
    setError(null);
    onRetryAttempt?.();
    try {
      const response = await fetch('/api/admin/passcode-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ passcode: passcode.trim() }),
      });

      const data = await response.json();
      if (!response.ok) {
        const codePrefix = data?.errorCode ? `${data.errorCode}: ` : 'ERR-401: ';
        setError(`${codePrefix}${data?.error || 'Incorrect organizer passcode.'}`);
        onAuthError?.('invalid');
        return;
      }

      setPasscode('');
      setError(null);
      onAuthenticated(data.token, data.email);
    } catch {
      setError('ERR-503: Unable to reach the server. Please try again.');
      onAuthError?.('invalid');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecoverySubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!recoverySecret.trim()) {
      setError('ERR-402: Please enter your Admin Recovery Secret.');
      onAuthError?.('invalid');
      return;
    }
    if (newPassword.trim().length < 4) {
      setError('ERR-400: New admin password must be at least 4 characters.');
      return;
    }
    if (newPassword.trim() !== confirmNewPassword.trim()) {
      setError('ERR-400: New password and confirmation do not match.');
      return;
    }

    setSubmitting(true);
    setError(null);
    onRetryAttempt?.();
    try {
      const response = await fetch('/api/admin/recover-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          recoverySecret: recoverySecret.trim(),
          newPassword: newPassword.trim(),
          confirmNewPassword: confirmNewPassword.trim(),
        }),
      });

      const data = await response.json();
      if (!response.ok) {
        const rawErr = String(data?.error || 'Invalid recovery secret.');
        const codePrefix = data?.errorCode ? `${data.errorCode}: ` : 'ERR-402: ';
        setError(rawErr.startsWith('ERR-') ? rawErr : `${codePrefix}${rawErr}`);
        onAuthError?.('invalid');
        return;
      }

      setRecoverySecret('');
      setNewPassword('');
      setConfirmNewPassword('');
      setPasscode('');
      setMode('passcode');
      setError(null);
      onAuthenticated(data.token, data.email);
    } catch {
      setError('ERR-503: Unable to reach the server. Please try again.');
      onAuthError?.('invalid');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-[#2A080C]/45 px-4 py-6 backdrop-blur-xs dark:bg-black/70"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 8 }}
            transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative my-auto w-full max-w-md rounded-xl border border-[#E5C28E]/65 bg-white p-7 shadow-xl dark:border-[#3B1E23] dark:bg-[#1C0D11]"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-login-heading"
          >
            <button
              type="button"
              onClick={onClose}
              aria-label="Close admin login"
              className="absolute top-5 right-5 flex h-9 w-9 items-center justify-center rounded-lg text-[#6D3840] transition-colors hover:bg-[#FCE7E5] hover:text-[#2A080C] focus-visible:outline-2 focus-visible:outline-[#6B0F1A] dark:text-[#CBB0B4] dark:hover:bg-[#261116] dark:hover:text-[#FAF2F2]"
            >
              <X className="h-4 w-4" />
            </button>

            <div className="mb-6">
              <p className="text-xs font-medium tracking-widest text-[#6B0F1A] uppercase dark:text-[#D47A84]">
                {mode === 'passcode' ? 'Organizer Console' : 'Password Recovery'}
              </p>
              <h2
                id="admin-login-heading"
                className="mt-1.5 font-serif text-3xl font-medium text-[#2A080C] dark:text-[#FAF2F2]"
              >
                {mode === 'passcode' ? 'Admin Login' : 'Reset Admin Password'}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#6D3840] dark:text-[#CBB0B4]">
                {mode === 'passcode'
                  ? 'Enter the organizer passcode to unlock guest management, live RSVPs, and front-page design customization.'
                  : 'Enter your Admin Recovery Secret to set a new organizer password and sign straight into the dashboard.'}
              </p>
            </div>

            {mode === 'passcode' ? (
              <form onSubmit={handlePasscodeSubmit} className="space-y-4">
                <div>
                  <label
                    htmlFor="organizer-passcode"
                    className="mb-1.5 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                  >
                    Organizer Passcode
                  </label>
                  <div className="relative">
                    <KeyRound className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9D7076] dark:text-[#9E7C82]" />
                    <input
                      id="organizer-passcode"
                      type="password"
                      value={passcode}
                      onChange={(e) => {
                        setPasscode(e.target.value);
                        if (error) {
                          setError(null);
                          onRetryAttempt?.();
                        }
                      }}
                      placeholder="Enter organizer passcode"
                      autoFocus
                      className="h-11 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 pr-4 pl-10 text-sm text-[#2A080C] placeholder:text-[#9D7076] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2] dark:placeholder:text-[#8E6D73]"
                    />
                  </div>
                </div>

                {error && (
                  <p className="rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#6B0F1A] px-4 text-sm font-medium text-white transition-colors hover:bg-[#520B13] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
                >
                  <Lock className="h-4 w-4" />
                  {submitting ? 'Verifying...' : 'Unlock Dashboard'}
                </button>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('recovery');
                      setError(null);
                      onRetryAttempt?.();
                    }}
                    className="text-xs font-medium text-[#6B0F1A] underline-offset-4 hover:underline dark:text-[#D47A84]"
                  >
                    Forgot Password? Use Recovery Secret
                  </button>
                </div>
              </form>
            ) : (
              <form onSubmit={handleRecoverySubmit} className="space-y-4">
                {recoverySecretConfigured === false && (
                  <p className="rounded-lg border border-[#C49243]/40 bg-[#FFF5F5] px-3.5 py-2.5 text-xs text-[#6B0F1A] dark:border-[#C49243]/35 dark:bg-[#261116] dark:text-[#F3B6BE]">
                    No Recovery Secret is stored yet. Set one inside the Admin Console under Password &amp; Recovery, or configure ADMIN_RECOVERY_SECRET in environment secrets.
                  </p>
                )}

                <div>
                  <label
                    htmlFor="admin-recovery-secret-input"
                    className="mb-1.5 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                  >
                    Admin Recovery Secret
                  </label>
                  <div className="relative">
                    <ShieldCheck className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#9D7076] dark:text-[#9E7C82]" />
                    <input
                      id="admin-recovery-secret-input"
                      type="password"
                      value={recoverySecret}
                      onChange={(e) => {
                        setRecoverySecret(e.target.value);
                        if (error) setError(null);
                      }}
                      placeholder="Enter your recovery secret"
                      autoFocus
                      className="h-11 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 pr-4 pl-10 text-sm text-[#2A080C] placeholder:text-[#9D7076] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2] dark:placeholder:text-[#8E6D73]"
                    />
                  </div>
                </div>

                <div>
                  <label
                    htmlFor="recovery-new-password"
                    className="mb-1.5 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                  >
                    New Admin Password
                  </label>
                  <input
                    id="recovery-new-password"
                    type="password"
                    value={newPassword}
                    onChange={(e) => {
                      setNewPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Minimum 4 characters"
                    className="h-11 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] placeholder:text-[#9D7076] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2] dark:placeholder:text-[#8E6D73]"
                  />
                </div>

                <div>
                  <label
                    htmlFor="recovery-confirm-password"
                    className="mb-1.5 block text-xs font-medium text-[#4A1C23] dark:text-[#E7D4D7]"
                  >
                    Confirm New Password
                  </label>
                  <input
                    id="recovery-confirm-password"
                    type="password"
                    value={confirmNewPassword}
                    onChange={(e) => {
                      setConfirmNewPassword(e.target.value);
                      if (error) setError(null);
                    }}
                    placeholder="Re-enter new password"
                    className="h-11 w-full rounded-lg border border-[#E5C28E]/70 bg-[#FFF5F5]/40 px-3.5 text-sm text-[#2A080C] placeholder:text-[#9D7076] focus:border-[#6B0F1A] focus:outline-none dark:border-[#47242A] dark:bg-[#110709] dark:text-[#FAF2F2] dark:placeholder:text-[#8E6D73]"
                  />
                </div>

                {error && (
                  <p className="rounded-lg border border-[#dc2626]/25 bg-[#dc2626]/5 px-3.5 py-2.5 text-xs text-[#991b1b] dark:border-[#f87171]/30 dark:bg-[#7f1d1d]/25 dark:text-[#fecaca]">
                    {error}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={submitting}
                  className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-[#6B0F1A] px-4 text-sm font-medium text-white transition-colors hover:bg-[#520B13] disabled:cursor-not-allowed disabled:opacity-60 dark:bg-[#D47A84] dark:text-[#110709] dark:hover:bg-[#E598A0] whitespace-nowrap shrink-0"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {submitting ? 'Resetting...' : 'Reset Password & Sign In'}
                </button>

                <div className="pt-1 text-center">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('passcode');
                      setError(null);
                      onRetryAttempt?.();
                    }}
                    className="text-xs font-medium text-[#6D3840] underline-offset-4 hover:text-[#2A080C] hover:underline dark:text-[#CBB0B4] dark:hover:text-[#FAF2F2]"
                  >
                    Back to Passcode Login
                  </button>
                </div>
              </form>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
