import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { m, useMotionTemplate, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import {
  ArrowRight,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  FileCheck2,
  History,
  Info,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Timer,
} from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Input } from '@/components/ui/input.jsx';
import { cn } from '@/components/ui/utils.js';
import { authApi } from '@/modules/auth/auth.api.js';
import { systemApi } from '@/services/system.api.js';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';
import { staggerContainer } from '@/motion/variants.js';

const SUPPORTED_FORMATS = [
  { label: 'Excel', className: 'border-success-border bg-success-bg text-success-text', dot: 'bg-success-dot' },
  { label: 'JSON', className: 'border-brand-primary-border bg-brand-primary-soft text-brand-primary-deep', dot: 'bg-brand-primary' },
  { label: 'BSON', className: 'border-brand-secondary-border bg-brand-secondary-soft text-brand-secondary-dark', dot: 'bg-brand-secondary' },
  { label: 'JS', className: 'border-accent-pink-border bg-accent-pink-soft text-accent-pink-dark', dot: 'bg-accent-pink' },
];

const PANEL_FEATURES = [
  {
    icon: ShieldCheck,
    title: 'No macros or scripts',
    text: 'Files are parsed safely, never executed.',
    tile: 'bg-accent-cyan/15 text-accent-cyan ring-white/10',
  },
  {
    icon: Timer,
    title: '50 MB guarded uploads',
    text: 'Validated on the client and again on the server.',
    tile: 'bg-brand-primary-light/15 text-brand-primary-light ring-white/10',
  },
  {
    icon: History,
    title: 'Metadata-only history',
    text: 'Your audit trail never stores row data.',
    tile: 'bg-accent-pink/15 text-accent-pink-light ring-white/10',
  },
];

const OAUTH_ERROR_MESSAGES = {
  not_configured: 'Google sign-in is not configured for this deployment. Please contact the administrator.',
  access_denied: 'Google sign-in was cancelled. Please try again.',
  invalid_state: 'The Google sign-in session expired. Please try again.',
  auth_failed: 'Google sign-in could not be verified. Please try again.',
  maintenance: 'The service is temporarily under maintenance. Please try again later.',
  account_suspended: 'This account has been suspended by the administrator.',
  account_deleted: 'This account has been permanently removed.',
};

const pageContainer = staggerContainer(0.07, 0.05);

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function AmbientBackdrop({ reduceMotion }) {
  const drift = (duration, dx, dy) =>
    reduceMotion
      ? {}
      : {
          animate: { x: [0, dx, 0], y: [0, dy, 0], scale: [1, 1.05, 1] },
          transition: { duration, repeat: Infinity, ease: 'easeInOut' },
        };

  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      <m.span
        {...drift(16, 26, -18)}
        className="absolute -left-24 top-[-8%] h-[360px] w-[360px] rounded-full bg-brand-primary/15 blur-3xl"
      />
      <m.span
        {...drift(20, -22, 24)}
        className="absolute right-[-6%] top-[10%] h-[300px] w-[300px] rounded-full bg-accent-pink/10 blur-3xl"
      />
      <m.span
        {...drift(24, 18, -20)}
        className="absolute bottom-[-16%] left-[32%] h-[420px] w-[420px] rounded-full bg-accent-cyan/10 blur-3xl"
      />
    </div>
  );
}

function BrandPanel({ reduceMotion }) {
  return (
    <m.aside
      variants={pageItem}
      aria-label="FazalDataConverter overview"
      className="relative isolate hidden overflow-hidden bg-gradient-deep lg:my-10 lg:flex lg:flex-col lg:rounded-[26px] lg:p-8 lg:shadow-brand-ambient xl:p-9"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-gradient-aurora opacity-25 mix-blend-soft-light"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
          backgroundSize: '36px 36px',
        }}
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-16 -top-16 h-60 w-60 rounded-full bg-accent-cyan/25 blur-3xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-24 -left-20 h-72 w-72 rounded-full bg-accent-pink/20 blur-3xl"
      />
      <Database
        aria-hidden="true"
        strokeWidth={1}
        className="pointer-events-none absolute -bottom-12 -left-10 h-72 w-72 text-white/[0.05]"
      />

      <div className="relative z-10 flex items-center gap-3">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/15 text-white ring-1 ring-white/25 backdrop-blur-sm">
          <FileCheck2 className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold tracking-tight text-white">
            fazal
            <span className="bg-gradient-to-r from-accent-cyan to-accent-pink bg-clip-text text-transparent">
              DataConverter
            </span>
          </p>
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">
            Precision conversion workspace
          </p>
        </div>
      </div>

      <div className="relative z-10 flex flex-1 flex-col justify-center gap-6 py-8">
        <div>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[10.5px] font-semibold uppercase tracking-[0.12em] text-white/75">
            <Sparkles className="h-3.5 w-3.5 text-accent-cyan" aria-hidden="true" />
            Secure workspace access
          </span>
          <h2 className="mt-4 max-w-md text-[25px] font-bold leading-[33px] tracking-tight text-white xl:text-[29px] xl:leading-[37px]">
            Convert datasets without breaking a single row.
          </h2>
          <p className="mt-3 max-w-md text-[13px] leading-[21px] text-white/65">
            Excel, JSON, BSON and JS conversions with schema validation, metadata-only audit trails,
            and zero script execution.
          </p>
        </div>

        <div className="max-w-md rounded-2xl border border-white/15 bg-white/10 p-3.5 backdrop-blur-sm">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-white/45">
            Conversion flow
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2.5">
            <span className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-2.5 py-1.5 text-[11.5px] font-semibold text-white ring-1 ring-white/20">
              <Database className="h-3.5 w-3.5 text-accent-cyan" aria-hidden="true" />
              Excel
            </span>
            <ArrowRight className="h-4 w-4 shrink-0 text-white/40" aria-hidden="true" />
            <span className="rounded-md bg-brand-primary-light/25 px-2 py-1 text-[10.5px] font-semibold text-white ring-1 ring-white/15">
              JSON
            </span>
            <span className="rounded-md bg-accent-pink/25 px-2 py-1 text-[10.5px] font-semibold text-white ring-1 ring-white/15">
              BSON
            </span>
            <span className="rounded-md bg-accent-cyan/25 px-2 py-1 text-[10.5px] font-semibold text-white ring-1 ring-white/15">
              JS
            </span>
          </div>
          <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/15">
            <m.span
              className="block h-full rounded-full bg-gradient-to-r from-accent-cyan via-brand-primary-light to-accent-pink"
              initial={{ width: '12%' }}
              animate={reduceMotion ? undefined : { width: ['12%', '100%'] }}
              transition={{ duration: 4.5, repeat: Infinity, repeatType: 'reverse', ease: 'easeInOut' }}
            />
          </div>
          <p className="mt-2.5 text-[10.5px] text-white/45">
            Round-trip safe · header and date checks on every job
          </p>
        </div>

        <ul className="space-y-3">
          {PANEL_FEATURES.map((feature) => {
            const Icon = feature.icon;
            return (
              <li key={feature.title} className="flex items-start gap-3">
                <span
                  className={cn(
                    'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ring-1',
                    feature.tile,
                  )}
                >
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </span>
                <span className="min-w-0">
                  <span className="block text-[12.5px] font-semibold text-white">{feature.title}</span>
                  <span className="block text-[11.5px] leading-[17px] text-white/55">{feature.text}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </div>

      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-5 text-[10.5px] text-white/40">
        <span>Sole admin · 1-year audit retention</span>
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
          Secure cookies · SameSite protected
        </span>
      </div>
    </m.aside>
  );
}

function GoogleMark() {
  return (
    <svg className="h-4 w-4" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

function ModeTabs({ mode, onChange }) {
  const userRef = useRef(null);
  const adminRef = useRef(null);

  function onKeyDown(event) {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'ArrowLeft' || event.key === 'Home' ? 'user' : 'admin';
    onChange(next);
    (next === 'user' ? userRef : adminRef).current?.focus();
  }

  const tabClass = (active) =>
    cn(
      'rounded-lg px-3 py-2 text-[12.5px] transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary',
      active
        ? 'bg-surface-primary font-semibold text-brand-primary shadow-sm ring-1 ring-brand-primary-border'
        : 'font-medium text-text-secondary hover:bg-surface-primary/60 hover:text-text-primary',
    );

  return (
    <div
      role="tablist"
      aria-label="Sign in mode"
      onKeyDown={onKeyDown}
      className="mb-6 grid grid-cols-2 gap-1 rounded-xl border border-border-subtle bg-surface-secondary p-1"
    >
      <button
        ref={userRef}
        type="button"
        role="tab"
        id="tab-user"
        aria-selected={mode === 'user'}
        aria-controls={mode === 'user' ? 'panel-user' : undefined}
        tabIndex={mode === 'user' ? 0 : -1}
        onClick={() => onChange('user')}
        className={tabClass(mode === 'user')}
      >
        Registered Users
      </button>
      <button
        ref={adminRef}
        type="button"
        role="tab"
        id="tab-admin"
        aria-selected={mode === 'admin'}
        aria-controls={mode === 'admin' ? 'panel-admin' : undefined}
        tabIndex={mode === 'admin' ? 0 : -1}
        onClick={() => onChange('admin')}
        className={tabClass(mode === 'admin')}
      >
        Admin Login
      </button>
    </div>
  );
}

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const reduceMotion = useReducedMotion();
  const [mode, setMode] = useState(location.state?.mode === 'admin' ? 'admin' : 'user');

  const [googleLoading, setGoogleLoading] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [error, setError] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [recoveryVisible, setRecoveryVisible] = useState(false);
  const [recoveryLoading, setRecoveryLoading] = useState(false);

  const cardRef = useRef(null);
  const pointerX = useMotionValue(50);
  const pointerY = useMotionValue(50);
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 140, damping: 18 });
  const rotateY = useSpring(rawRotateY, { stiffness: 140, damping: 18 });
  const spotlight = useMotionTemplate`radial-gradient(420px circle at ${pointerX}% ${pointerY}%, rgba(81,69,229,0.10), transparent 60%)`;

  function handleCardPointerMove(event) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    pointerX.set(px * 100);
    pointerY.set(py * 100);
    if (reduceMotion) return;
    rawRotateX.set((0.5 - py) * 4);
    rawRotateY.set((px - 0.5) * 5);
  }

  function handleCardPointerLeave() {
    pointerX.set(50);
    pointerY.set(50);
    rawRotateX.set(0);
    rawRotateY.set(0);
  }

  const registeredRedirect = location.state?.from || '/converter';

  // The OAuth callback lands back here with either auth=success or auth_error.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const outcome = params.get('auth');
    const errorCode = params.get('auth_error');

    if (!outcome && !errorCode) return undefined;

    if (errorCode) {
      setError(OAUTH_ERROR_MESSAGES[errorCode] || 'Google sign-in could not be completed. Please try again.');
      return undefined;
    }

    const requested = params.get('returnTo');
    const returnTo = requested && requested.startsWith('/') && !requested.startsWith('//')
      ? requested
      : authApi.getStoredReturnTo();

    let cancelled = false;
    setGoogleLoading(true);

    authApi
      .getCurrentUser()
      .then((result) => {
        if (cancelled) return;
        if (result?.success) {
          authApi.clearStoredReturnTo();
          navigate(returnTo, { replace: true });
        } else {
          setError('Google sign-in could not be completed. Please try again.');
        }
      })
      .catch(() => {
        if (!cancelled) setError('Google sign-in could not be completed. Please try again.');
      })
      .finally(() => {
        if (!cancelled) setGoogleLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [location.search, navigate]);

  async function handleGoogleLogin() {
    setError('');
    setGoogleLoading(true);
    try {
      const result = await authApi.googleLogin(registeredRedirect);
      if (result?.redirecting) return;
      if (result?.success) {
        authApi.clearStoredReturnTo();
        navigate(registeredRedirect, { replace: true });
      } else {
        setError('Google sign-in could not be completed. Please try again.');
      }
    } catch (loginError) {
      setError(loginError.message || 'Google sign-in failed. Please try again.');
    } finally {
      setGoogleLoading(false);
    }
  }

  async function handleAdminSubmit(event) {
    event.preventDefault();
    setError('');
    setAdminLoading(true);
    try {
      const result = await authApi.adminLogin(email.trim(), password);
      if (result?.success) {
        navigate('/admin', { replace: true });
      } else {
        setError('Incorrect admin email or password.');
      }
    } catch (loginError) {
      if (loginError.status === 423) {
        navigate('/admin/lockout', { replace: true });
        return;
      }
      const remaining = loginError.data?.remainingAttempts;
      setError(
        loginError.status === 401 && typeof remaining === 'number'
          ? `Incorrect admin email or password. ${remaining} attempt${remaining === 1 ? '' : 's'} remaining before a 15-minute lockout.`
          : loginError.message || 'Admin sign-in failed. Please try again.',
      );
    } finally {
      setAdminLoading(false);
    }
  }

  async function handleRecoveryRequest() {
    setError('');
    setRecoveryVisible(false);
    if (!email.trim()) {
      setError('Enter the admin email first, then request a recovery link.');
      return;
    }
    setRecoveryLoading(true);
    try {
      await systemApi.requestAdminRecovery(email.trim());
      setRecoveryVisible(true);
    } catch (recoveryError) {
      setError(recoveryError.message || 'Recovery request could not be sent.');
    } finally {
      setRecoveryLoading(false);
    }
  }

  return (
    <div
      className="relative flex min-h-screen w-full overflow-x-hidden text-text-primary"
      style={{
        background:
          'radial-gradient(at 8% 6%, rgba(81, 69, 229, 0.10), transparent 45%), radial-gradient(at 92% 94%, rgba(236, 72, 153, 0.10), transparent 45%), #f8f9fc',
      }}
    >
      <AmbientBackdrop reduceMotion={reduceMotion} />

      <m.div
        initial="hidden"
        animate="visible"
        variants={pageContainer}
        className="relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 items-stretch lg:grid-cols-[0.9fr_1fr] lg:gap-8 lg:px-8 xl:gap-12"
      >
        <BrandPanel reduceMotion={reduceMotion} />

        <div className="flex w-full flex-col items-center justify-center px-4 py-8 sm:px-8 lg:px-0 lg:py-12">
          <div className="w-full max-w-md [perspective:1100px]">
            <m.section
              ref={cardRef}
              onPointerMove={handleCardPointerMove}
              onPointerLeave={handleCardPointerLeave}
              variants={pageItem}
              aria-labelledby="signin-title"
              style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
              className="relative w-full overflow-hidden rounded-[24px] border border-border-subtle bg-surface-primary/95 p-6 shadow-panel backdrop-blur-sm sm:p-8"
            >
              <span aria-hidden="true" className="absolute inset-x-0 top-0 h-1 bg-gradient-brand" />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -right-16 -top-16 h-40 w-40 rounded-full bg-brand-primary/10 blur-2xl"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-20 -left-16 h-44 w-44 rounded-full bg-accent-pink/10 blur-2xl"
              />
              <m.span
                aria-hidden="true"
                style={{ backgroundImage: spotlight }}
                className="pointer-events-none absolute inset-0"
              />

            <div className="relative mb-6 flex flex-col items-center text-center">
              <m.span
                whileHover={reduceMotion ? undefined : { rotate: 6, scale: 1.04 }}
                transition={{ duration: DURATION.fast, ease: EASE }}
                className="mb-4 flex h-12 w-12 items-center justify-center rounded-[14px] bg-gradient-brand text-text-inverse shadow-brand-ambient ring-4 ring-brand-primary-soft"
              >
                <FileCheck2 className="h-6 w-6" aria-hidden="true" />
              </m.span>
              <h1 id="signin-title" className="text-[24px] font-bold leading-8 tracking-tight text-text-primary">
                FazalDataConverter
              </h1>
              <p className="mt-1 text-[13.5px] leading-5 text-text-secondary">
                Precision dataset conversion for technical teams
              </p>
            </div>

            <ModeTabs
              mode={mode}
              onChange={(next) => {
                setMode(next);
                setError('');
              }}
            />

            {error ? (
              <p
                role="alert"
                className="mb-4 animate-fade-in rounded-lg border border-error-border bg-error-bg px-3 py-2 text-body-sm text-error-text"
              >
                {error}
              </p>
            ) : null}

            {mode === 'user' ? (
              <div role="tabpanel" id="panel-user" aria-labelledby="tab-user" className="flex flex-col">
                <m.button
                  type="button"
                  onClick={handleGoogleLogin}
                  disabled={googleLoading}
                  whileHover={googleLoading || reduceMotion ? undefined : { y: -2 }}
                  whileTap={googleLoading || reduceMotion ? undefined : { scale: 0.99 }}
                  transition={{ duration: DURATION.fast, ease: EASE }}
                  className="group flex w-full items-center justify-center gap-3 rounded-xl bg-gradient-brand px-4 py-3 text-sm font-semibold text-text-inverse shadow-brand-ambient transition-colors duration-200 hover:bg-gradient-brand-hover hover:shadow-violet-ambient focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  <span className="flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full bg-white p-0.5 transition-transform duration-200 group-hover:scale-105">
                    {googleLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin text-brand-primary" aria-hidden="true" />
                    ) : (
                      <GoogleMark />
                    )}
                  </span>
                  <span>{googleLoading ? 'Connecting to Google...' : 'Sign in with Google'}</span>
                  {googleLoading ? null : (
                    <ArrowRight
                      className="h-4 w-4 text-white/70 transition-transform duration-200 group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  )}
                </m.button>

                <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-brand-primary-border/70 bg-gradient-lavender p-3.5">
                  <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-surface-primary text-brand-primary shadow-sm">
                    <Info className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <p className="text-[12.5px] leading-[18px] text-text-secondary">
                    First-time sign-in automatically creates your workspace account. No separate
                    registration is required.
                  </p>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-border-subtle pt-5">
                  <span className="text-label-sm uppercase tracking-[0.05em] text-text-muted">
                    Supported Formats
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {SUPPORTED_FORMATS.map((format) => (
                      <span
                        key={format.label}
                        className={cn(
                          'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-[3px] text-label-sm font-semibold tracking-[0.01em] transition-transform duration-200 hover:-translate-y-0.5',
                          format.className,
                        )}
                      >
                        <span className={cn('h-1.5 w-1.5 rounded-full', format.dot)} aria-hidden="true" />
                        {format.label}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div role="tabpanel" id="panel-admin" aria-labelledby="tab-admin" className="flex flex-col">
                <form className="flex flex-col gap-4" onSubmit={handleAdminSubmit}>
                  <div className="flex flex-col gap-1.5">
                    <label htmlFor="admin-email" className="text-[13px] font-medium text-text-primary">
                      Admin Email
                    </label>
                    <Input
                      id="admin-email"
                      type="email"
                      icon={Mail}
                      autoComplete="username"
                      placeholder="admin@fazaldataconverter.io"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                      required
                    />
                  </div>

                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="admin-password" className="text-[13px] font-medium text-text-primary">
                        Password
                      </label>
                      <button
                        type="button"
                        onClick={handleRecoveryRequest}
                        disabled={recoveryLoading}
                        className="text-[12.5px] font-medium text-brand-primary underline-offset-2 hover:text-brand-primary-deep hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary disabled:opacity-60"
                      >
                        {recoveryLoading ? 'Sending…' : 'Forgot Password?'}
                      </button>
                    </div>
                    <div className="relative">
                      <Input
                        id="admin-password"
                        type={showPassword ? 'text' : 'password'}
                        icon={Lock}
                        autoComplete="current-password"
                        placeholder="Enter admin password"
                        value={password}
                        onChange={(event) => setPassword(event.target.value)}
                        required
                        className="pr-11"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPassword((visible) => !visible)}
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        aria-pressed={showPassword}
                        className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-brand-primary-soft hover:text-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
                      >
                        {showPassword ? (
                          <EyeOff className="h-[18px] w-[18px]" aria-hidden="true" />
                        ) : (
                          <Eye className="h-[18px] w-[18px]" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>

                  {recoveryVisible ? (
                    <div
                      role="status"
                      className="flex items-center gap-2 rounded-lg border border-brand-primary-border bg-brand-primary-soft px-3 py-2 text-[12.5px] text-brand-primary"
                    >
                      <Mail className="h-[18px] w-[18px] shrink-0" aria-hidden="true" />
                      <span>If this email is registered, a single-use recovery link valid for 15 minutes has been sent.</span>
                    </div>
                  ) : null}

                  <Button
                    type="submit"
                    size="large"
                    disabled={adminLoading}
                    className="mt-1 w-full bg-gradient-brand shadow-brand-ambient transition-transform duration-200 hover:-translate-y-0.5 hover:bg-gradient-brand-hover"
                  >
                    {adminLoading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                        Signing in...
                      </>
                    ) : (
                      'Sign in as Admin'
                    )}
                  </Button>
                </form>

                <div className="mt-5 flex items-start gap-2.5 rounded-xl border border-warning-border bg-gradient-to-br from-warning-bg to-accent-pink-soft/50 p-3.5">
                  <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-surface-primary/70 text-warning-text shadow-sm">
                    <ShieldCheck className="h-[18px] w-[18px]" aria-hidden="true" />
                  </span>
                  <div className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1.5 text-[13px] font-semibold text-warning-text">
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      Lockout Protection Active
                    </span>
                    <p className="text-[12px] leading-[17px] text-warning-text">
                      Sole Admin account only. 5 consecutive failed attempts trigger a 15-minute temporary
                      lockout.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </m.section>
          </div>

          <m.p
            variants={pageItem}
            className="mt-5 max-w-md text-center text-[12px] leading-5 text-text-muted"
          >
            By continuing you agree to the{' '}
            <Link
              to="/terms"
              className="font-medium text-brand-primary underline-offset-2 hover:text-brand-primary-deep hover:underline"
            >
              Terms
            </Link>{' '}
            and{' '}
            <Link
              to="/privacy"
              className="font-medium text-brand-primary underline-offset-2 hover:text-brand-primary-deep hover:underline"
            >
              Privacy Policy
            </Link>
            .
          </m.p>
        </div>
      </m.div>
    </div>
  );
}
