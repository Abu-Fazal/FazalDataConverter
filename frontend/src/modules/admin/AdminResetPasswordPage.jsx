import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { m } from 'motion/react';
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, ShieldCheck } from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Input } from '@/components/ui/input.jsx';
import { Label } from '@/components/ui/label.jsx';
import { systemApi } from '@/services/system.api.js';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

const MIN_PASSWORD_LENGTH = 12;

/**
 * Public completion of the emailed admin recovery link (PRD §3.5).
 * The token is single-use and expires after 15 minutes; on success every
 * admin session is signed out and the operator returns to the login screen.
 */
export function AdminResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token') || '';
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  const mismatch = confirm.length > 0 && password !== confirm;
  const tooShort = password.length > 0 && password.length < MIN_PASSWORD_LENGTH;
  const canSubmit =
    !submitting && token.length > 0 && password.length >= MIN_PASSWORD_LENGTH && password === confirm;

  async function handleSubmit(event) {
    event.preventDefault();
    if (!canSubmit) return;
    setError('');
    setSubmitting(true);
    try {
      await systemApi.resetAdminPassword(token, password);
      setDone(true);
    } catch (submitError) {
      setError(submitError.message || 'The password could not be updated. Request a new link.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="flex min-h-screen w-full items-center justify-center overflow-x-hidden bg-surface-app px-5 py-8 text-text-primary sm:px-6">
      <m.div
        initial="hidden"
        animate="visible"
        variants={{ hidden: {}, visible: { transition: { staggerChildren: 0.06 } } }}
        className="w-full max-w-lg"
      >
        <m.section
          variants={pageItem}
          aria-labelledby="admin-reset-title"
          className="relative overflow-hidden rounded-[22px] border border-border-subtle bg-surface-primary p-6 shadow-panel sm:p-8"
        >
          <span
            className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-brand-primary via-brand-secondary to-accent-cyan"
            aria-hidden="true"
          />
          <div className="flex flex-col items-center text-center">
            <span
              className="mb-4 flex h-12 w-12 items-center justify-center rounded-[14px] bg-gradient-brand text-text-inverse shadow-brand-ambient ring-4 ring-brand-primary/10"
              aria-hidden="true"
            >
              {done ? <CheckCircle2 className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
            </span>
            <h1 id="admin-reset-title" className="text-[24px] font-bold leading-8 tracking-tight text-text-primary">
              {done ? 'Admin password updated' : 'Set a new admin password'}
            </h1>
            <p className="mt-1 max-w-sm text-[13.5px] leading-5 text-text-secondary">
              {done
                ? 'Every admin session was signed out. Sign in with the new password; the recovery link can no longer be used.'
                : 'This page completes the single-use recovery link emailed to the Sole Admin. Links expire 15 minutes after they are sent.'}
            </p>
          </div>

          {error ? (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-error-border bg-error-bg px-3 py-2 text-body-sm text-error-text"
            >
              {error}
            </p>
          ) : null}

          {!token && !done ? (
            <p
              role="alert"
              className="mt-5 rounded-lg border border-warning-border bg-warning-bg px-3 py-2 text-body-sm text-warning-text"
            >
              This page needs a recovery token. Request a new link from the lockout screen.
            </p>
          ) : null}

          {done ? (
            <div className="mt-6 flex justify-center">
              <Button asChild size="medium">
                <Link to="/login" state={{ mode: 'admin' }}>
                  <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                  Go to admin sign in
                </Link>
              </Button>
            </div>
          ) : (
            <form className="mt-6 space-y-4" onSubmit={handleSubmit}>
              <div className="space-y-1.5">
                <Label htmlFor="admin-new-password">New password</Label>
                <Input
                  id="admin-new-password"
                  type="password"
                  autoComplete="new-password"
                  minLength={MIN_PASSWORD_LENGTH}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  required
                />
                <p className={tooShort ? 'text-label-sm text-error-text' : 'text-label-sm text-text-muted'}>
                  At least {MIN_PASSWORD_LENGTH} characters.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="admin-confirm-password">Confirm password</Label>
                <Input
                  id="admin-confirm-password"
                  type="password"
                  autoComplete="new-password"
                  value={confirm}
                  onChange={(event) => setConfirm(event.target.value)}
                  required
                />
                {mismatch ? (
                  <p role="alert" className="text-label-sm text-error-text">
                    Passwords do not match.
                  </p>
                ) : null}
              </div>

              <Button type="submit" size="large" className="w-full" disabled={!canSubmit}>
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                Update password
              </Button>
            </form>
          )}

          <div className="mt-6 flex flex-col items-center gap-3 border-t border-border-subtle pt-5">
            <Button asChild variant="outline" size="small" className="w-full sm:w-auto">
              <Link to="/admin/lockout">
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                Back to lockout / recovery
              </Link>
            </Button>
            <p className="flex items-start gap-2 text-[11px] leading-4 text-text-muted">
              <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              The new password is stored as a bcrypt hash. Completing recovery signs out every admin device.
            </p>
          </div>
        </m.section>
      </m.div>
    </div>
  );
}
