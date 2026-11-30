import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import {
  ArrowLeft,
  CheckCircle2,
  Loader2,
  Lock,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Timer,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Input } from '@/components/ui/input.jsx';
import { systemApi } from '@/services/system.api.js';
import { formatClock, formatDateTime } from '@/modules/admin/admin.format.js';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';
import { staggerContainer } from '@/motion/variants.js';

const pageContainer = staggerContainer(0.07, 0.05);

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

/**
 * Sole-admin lockout state and password recovery (PRD §3.6).
 * Public screen — no navbar or footer shell, no credential hints.
 */
export function AdminLockoutPage() {
  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [remaining, setRemaining] = useState(0);
  const [email, setEmail] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [recoveryMessage, setRecoveryMessage] = useState('');
  const [error, setError] = useState('');
  const refreshingRef = useRef(false);

  const loadStatus = useCallback(async () => {
    try {
      const res = await systemApi.getLockoutStatus();
      setStatus(res);
      setRemaining(res?.remainingSeconds || 0);
      setError('');
    } catch (loadError) {
      setError(loadError.message || 'Could not read the lockout status.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (remaining <= 0) return undefined;
    const timer = window.setInterval(() => {
      setRemaining((current) => Math.max(0, current - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [remaining]);

  useEffect(() => {
    if (remaining > 0 || loading || !status?.locked || refreshingRef.current) return;
    refreshingRef.current = true;
    loadStatus().finally(() => {
      refreshingRef.current = false;
    });
  }, [remaining, loading, status?.locked, loadStatus]);

  async function handleRecovery(event) {
    event.preventDefault();
    setError('');
    setRequesting(true);
    try {
      const result = await systemApi.requestAdminRecovery(email.trim());
      setRecoveryMessage(
        result?.message ||
          'If this email is registered, a single-use recovery link valid for 15 minutes has been sent.',
      );
    } catch (requestError) {
      setError(requestError.message || 'Recovery request could not be sent.');
    } finally {
      setRequesting(false);
    }
  }

  const totalSeconds = (status?.durationMinutes || 15) * 60;
  const progress = status?.locked
    ? Math.min(100, Math.max(0, ((totalSeconds - remaining) / Math.max(totalSeconds, 1)) * 100))
    : 0;

  return (
    <m.div
      initial="hidden"
      animate="visible"
      variants={pageContainer}
      className="flex min-h-screen w-full items-center justify-center overflow-x-hidden px-5 py-8 text-text-primary sm:px-6"
      style={{
        background:
          'radial-gradient(at 50% 26%, rgba(81, 69, 229, 0.14), transparent 58%), radial-gradient(at 86% 78%, rgba(236, 72, 153, 0.10), transparent 52%), radial-gradient(at 10% 88%, rgba(34, 211, 238, 0.10), transparent 50%), #f8f9fc',
      }}
    >
      <div className="relative w-full max-w-lg">
        <m.div
          variants={pageItem}
          className="pointer-events-none absolute -left-12 -top-12 h-48 w-48 rounded-full blur-3xl"
          style={{ background: 'rgba(81, 69, 229, 0.16)' }}
          aria-hidden="true"
        />
        <m.div
          variants={pageItem}
          className="pointer-events-none absolute -bottom-12 -right-12 h-56 w-56 rounded-full blur-3xl"
          style={{ background: 'rgba(168, 85, 247, 0.16)' }}
          aria-hidden="true"
        />
        <m.div
          variants={pageItem}
          className="pointer-events-none absolute right-1/4 top-1/3 h-32 w-32 rounded-full blur-3xl"
          style={{ background: 'rgba(34, 211, 238, 0.14)' }}
          aria-hidden="true"
        />

        <m.section
          variants={pageItem}
          aria-labelledby="lockout-title"
          className="relative overflow-hidden rounded-[22px] border border-border-subtle bg-surface-primary p-6 shadow-panel transition-shadow duration-300 hover:shadow-dialog sm:p-8"
        >
          <span
            className="pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r from-danger via-brand-secondary to-accent-cyan"
            aria-hidden="true"
          />
          <span
            className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full bg-brand-primary/5 blur-2xl"
            aria-hidden="true"
          />
          <div className="flex flex-col items-center text-center">
            <m.div
              variants={pageItem}
              whileHover={{ rotate: -6, scale: 1.05 }}
              transition={{ duration: DURATION.base, ease: EASE }}
              className="mb-4 flex h-12 w-12 items-center justify-center rounded-[14px] bg-gradient-to-br from-danger to-[#B42318] text-text-inverse shadow-brand-ambient ring-4 ring-danger/10"
            >
              {loading ? (
                <Loader2 className="h-6 w-6 animate-spin" aria-hidden="true" />
              ) : (
                <ShieldAlert className="h-6 w-6" aria-hidden="true" />
              )}
            </m.div>
            <h1 id="lockout-title" className="text-[24px] font-bold leading-8 tracking-tight text-text-primary">
              {loading ? 'Checking admin access' : status?.locked ? 'Admin access temporarily locked' : 'No active lockout'}
            </h1>
            <p className="mt-1 max-w-sm text-[13.5px] leading-5 text-text-secondary">
              {loading
                ? 'Reading the current administrative lockout state.'
                : status?.locked
                  ? 'Too many consecutive failed sign-in attempts triggered a temporary safety lockout on the Sole Admin account.'
                  : 'The admin account is not currently locked. You can return to the sign-in screen and try again.'}
            </p>
          </div>

          {error ? (
            <m.p
              variants={pageItem}
              role="alert"
              className="mt-5 rounded-lg border border-error-border bg-error-bg px-3 py-2 text-body-sm text-error-text"
            >
              {error}
            </m.p>
          ) : null}

          {!loading && status?.locked ? (
            <>
              <m.div
                variants={pageItem}
                className="mt-6 rounded-[16px] border border-error-border bg-gradient-to-br from-error-bg via-error-bg to-accent-pink-soft/40 px-5 py-5 text-center"
              >
                <p className="flex items-center justify-center gap-1.5 text-label-sm uppercase tracking-[0.05em] text-error-text">
                  <Timer size={14} aria-hidden="true" />
                  Time remaining
                </p>
                <p
                  className="mt-1 bg-gradient-to-r from-danger via-brand-secondary to-brand-primary bg-clip-text text-[40px] font-bold leading-tight tabular-nums text-transparent"
                  aria-live="polite"
                  aria-label={`${Math.floor(remaining / 60)} minutes and ${remaining % 60} seconds remaining`}
                >
                  {formatClock(remaining)}
                </p>
                <div
                  className="mx-auto mt-2 h-1.5 w-full max-w-xs overflow-hidden rounded-full bg-surface-secondary"
                  role="progressbar"
                  aria-label="Lockout window elapsed"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress)}
                >
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-danger to-accent-pink transition-all duration-1000"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-2 text-[11.5px] text-text-secondary">
                  Lockout ends {status.lockoutEndsAt ? formatDateTime(status.lockoutEndsAt) : 'shortly'} ·{' '}
                  {status.durationMinutes}-minute window
                </p>
              </m.div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-left">
                <m.div
                  variants={pageItem}
                  className="rounded-xl border border-border-subtle bg-surface-app px-3 py-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-primary-border hover:shadow-card"
                >
                  <dt className="text-[11px] uppercase tracking-[0.05em] text-text-muted">Failed attempts</dt>
                  <dd className="mt-0.5 text-body-md font-semibold tabular-nums text-text-primary">
                    {status.failedAttempts} / {status.threshold}
                  </dd>
                </m.div>
                <m.div
                  variants={pageItem}
                  className="rounded-xl border border-border-subtle bg-surface-app px-3 py-2 transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-primary-border hover:shadow-card"
                >
                  <dt className="text-[11px] uppercase tracking-[0.05em] text-text-muted">Source IP</dt>
                  <dd className="mt-0.5 truncate font-mono text-xs text-text-primary">{status.lastSourceIp || 'unknown'}</dd>
                </m.div>
              </dl>
            </>
          ) : null}

          {!loading && !status?.locked ? (
            <m.div
              variants={pageItem}
              className="mt-6 flex items-center gap-2 rounded-xl border border-success-border bg-gradient-to-r from-success-bg to-accent-cyan-soft/60 px-3 py-2.5 text-body-sm text-success-text"
            >
              <CheckCircle2 size={16} className="shrink-0" aria-hidden="true" />
              Sign-in attempts are available again.
            </m.div>
          ) : null}

          <m.div
            variants={pageItem}
            className="mt-6 rounded-2xl border border-border-subtle bg-gradient-to-b from-surface-app to-surface-primary p-4 sm:p-5"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary">
                <Lock className="h-4 w-4" aria-hidden="true" />
              </span>
              <h2 className="text-label-lg font-semibold text-text-primary">Request a recovery link</h2>
            </div>
            <p className="mt-2 text-[12.5px] leading-5 text-text-secondary">
              Enter the Sole Admin email. If it matches, a single-use link valid for 15 minutes is sent.
              Responses are always generic so the account identity is never disclosed.
            </p>

            {recoveryMessage ? (
              <div
                role="status"
                className="mt-3 flex items-start gap-2 rounded-lg border border-info-border bg-info-bg px-3 py-2 text-body-sm text-info-text"
              >
                <Mail size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>{recoveryMessage}</span>
              </div>
            ) : (
              <form className="mt-3 flex flex-col gap-3 sm:flex-row" onSubmit={handleRecovery}>
                <div className="min-w-0 flex-1">
                  <label htmlFor="recovery-email" className="sr-only">
                    Admin email
                  </label>
                  <Input
                    id="recovery-email"
                    type="email"
                    icon={Mail}
                    autoComplete="email"
                    placeholder="admin@fazaldataconverter.io"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    required
                  />
                </div>
                <Button
                  type="submit"
                  size="medium"
                  disabled={requesting}
                  className="transition-all duration-200 hover:-translate-y-0.5 hover:shadow-card-hover"
                >
                  {requesting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  Send link
                </Button>
              </form>
            )}
          </m.div>

          <m.div variants={pageItem} className="mt-6 flex flex-col items-center gap-3 border-t border-border-subtle pt-5">
            <Button
              asChild
              variant="outline"
              size="small"
              className="w-full transition-all duration-200 hover:-translate-y-0.5 hover:border-brand-primary-border hover:bg-brand-primary-soft hover:text-brand-primary sm:w-auto"
            >
              <Link to="/login" state={{ mode: 'admin' }}>
                <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
                Back to sign in
              </Link>
            </Button>
            <p className="flex items-start gap-2 text-[11px] leading-4 text-text-muted">
              <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
              Lockouts last {status?.durationMinutes ?? 15} minutes and counters reset only after a
              successful sign-in. Every attempt is recorded in the security ledger.
            </p>
            {status?.locked ? (
              <Badge variant="warning" dot>
                Lockout protection active
              </Badge>
            ) : null}
          </m.div>
        </m.section>
      </div>
    </m.div>
  );
}