import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { m } from 'motion/react';
import {
  AlertTriangle,
  BadgeCheck,
  Database,
  Infinity as InfinityIcon,
  Loader2,
  Lock,
  LogOut,
  Monitor,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
  Smartphone,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.jsx';
import { Badge } from '@/components/ui/badge.jsx';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card.jsx';
import { Progress } from '@/components/ui/progress.jsx';
import { Skeleton } from '@/components/ui/skeleton.jsx';
import { cn } from '@/components/ui/utils.js';
import { StaggerItem } from '@/motion/Reveal.jsx';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';
import { fadeUp, staggerContainer } from '@/motion/variants.js';
import { DeleteAccountDialog } from '@/modules/account/DeleteAccountDialog.jsx';
import { ReportProblemCard } from '@/modules/reports/ReportProblemCard.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.jsx';
import { authApi } from '@/modules/auth/auth.api.js';
import { accountApi } from '@/modules/account/account.api.js';
import { formatBytes } from '@/modules/history/history.format.js';

const GIB = 1024 * 1024 * 1024;

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function isMobileDevice(device = '') {
  return /Android|iOS|iPhone|iPad/i.test(device);
}

function formatLastActive(value) {
  if (!value) return 'Unknown';
  const diff = Date.now() - new Date(value).getTime();
  if (!Number.isFinite(diff) || diff < 0) return 'Just now';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hr${hours === 1 ? '' : 's'} ago`;
  const days = Math.floor(hours / 24);
  return `${days} day${days === 1 ? '' : 's'} ago`;
}

function ReadOnlyField({ label, value }) {
  return (
    <div>
      <dt className="text-label-sm uppercase tracking-wider text-text-muted">{label}</dt>
      <dd className="mt-1 flex items-center gap-2 rounded-lg border border-border-subtle bg-surface-app px-3 py-2.5">
        <Lock className="h-4 w-4 shrink-0 text-text-muted" aria-hidden="true" />
        <span className="truncate text-body-md font-medium text-text-primary">{value || '—'}</span>
      </dd>
    </div>
  );
}

function StorageTile({ icon: Icon, label, count, detail, tone = 'bg-brand-primary-soft text-brand-primary' }) {
  return (
    <div className="rounded-xl border border-border-subtle bg-surface-app p-3.5 transition-[border-color,background-color,transform] duration-200 hover:-translate-y-0.5 hover:border-brand-primary-border hover:bg-surface-primary">
      <span className="flex items-center gap-2 text-label-sm uppercase tracking-wider text-text-muted">
        <span className={cn('flex h-6 w-6 items-center justify-center rounded-lg', tone)} aria-hidden="true">
          <Icon className="h-3.5 w-3.5" />
        </span>
        {label}
      </span>
      <p className="mt-1 text-headline-sm font-bold tabular-nums text-text-primary">
        {count.toLocaleString('en-US')}
      </p>
      <p className="text-label-sm tabular-nums text-text-muted">{detail}</p>
    </div>
  );
}

export function AccountPage() {
  const navigate = useNavigate();
  const [account, setAccount] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [signOutAllOpen, setSignOutAllOpen] = useState(false);
  const [signingOutAll, setSigningOutAll] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const [revokingSid, setRevokingSid] = useState('');
  const [revokingOthers, setRevokingOthers] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await accountApi.getAccount();
      setAccount(response);
      setError('');
    } catch (loadError) {
      setError(loadError.message || 'Could not load your account details.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function handleSignOut() {
    setSigningOut(true);
    await authApi.logout();
    toast.success('Signed out of this device');
    navigate('/');
  }

  async function handleRevokeSession(sid) {
    setRevokingSid(sid);
    try {
      await accountApi.revokeSession(sid);
      toast.success('Device session revoked');
      await load();
    } catch (revokeError) {
      toast.error(revokeError.message || 'Could not revoke this device session.');
    } finally {
      setRevokingSid('');
    }
  }

  async function handleRevokeOthers() {
    setRevokingOthers(true);
    try {
      const response = await accountApi.revokeOtherSessions();
      toast.success(response?.message || 'Other device sessions revoked');
      await load();
    } catch (revokeError) {
      toast.error(revokeError.message || 'Could not revoke the other device sessions.');
    } finally {
      setRevokingOthers(false);
    }
  }

  async function handleSignOutEverywhere() {
    setSigningOutAll(true);
    try {
      await accountApi.revokeAllSessions();
      authApi.forgetLocalSession();
      setSignOutAllOpen(false);
      toast.success('Signed out of every device');
      navigate('/');
    } catch (signOutError) {
      toast.error(signOutError.message || 'Could not sign out of every device.');
    } finally {
      setSigningOutAll(false);
    }
  }

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-label="Loading account settings">
        <Skeleton className="h-4 w-64" />
        <Skeleton className="h-9 w-80 max-w-full" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="space-y-6">
            <Skeleton className="h-72 w-full" />
            <Skeleton className="h-56 w-full" />
          </div>
          <div className="space-y-6">
            <Skeleton className="h-80 w-full" />
            <Skeleton className="h-48 w-full" />
          </div>
        </div>
      </div>
    );
  }

  if (error || !account) {
    return (
      <div className="mx-auto max-w-lg rounded-xl border border-error-border bg-surface-primary p-8 text-center shadow-card">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-error-bg text-error-text">
          <AlertTriangle className="h-6 w-6" aria-hidden="true" />
        </span>
        <h1 className="mt-4 text-headline-sm text-text-primary">Account settings are unavailable</h1>
        <p className="mt-1 text-body-sm text-text-secondary">{error || 'Please sign in again to continue.'}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <Button
            onClick={() => {
              setLoading(true);
              setError('');
              load();
            }}
          >
            <RefreshCw className="mr-2 h-4 w-4" aria-hidden="true" />
            Try again
          </Button>
          <Button variant="outline" onClick={() => navigate('/login')}>
            Go to sign in
          </Button>
        </div>
      </div>
    );
  }

  const { profile, session, storage } = account;
  const sessions = Array.isArray(account.sessions) && account.sessions.length > 0
    ? account.sessions
    : [
        {
          id: session.id || 'current',
          shortId: session.id || 'current',
          device: session.device || 'Current browser',
          current: true,
          lastSeenAt: session.authenticatedAt,
        },
      ];
  const otherSessions = sessions.filter((entry) => !entry.current);
  const isAdmin = profile.role === 'admin';
  const isGoogle = profile.provider === 'google';
  const quota = storage.quotaBytes || GIB;
  const used = storage.usedBytes || 0;
  const percent = Math.min(100, Math.round((used / quota) * 1000) / 10);
  const percentLabel = used > 0 && percent < 0.1 ? '<0.1' : String(percent);
  const donutStop = Math.max(percent, 0.5);
  const displayName = profile.name || 'User';
  const initial = displayName.charAt(0).toUpperCase();

  return (
    <m.section
      aria-labelledby="account-heading"
      data-motion
      initial="hidden"
      animate="visible"
      variants={pageContainer}
      className="space-y-6"
    >
      <m.div
        variants={pageItem}
        className="relative isolate overflow-hidden rounded-2xl border border-border-subtle bg-gradient-lavender p-5 sm:p-6"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-14 -top-20 h-48 w-48 rounded-full bg-brand-primary/10 blur-3xl"
        />
        <div className="relative flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-label-sm uppercase tracking-wider">
              <span className="text-brand-primary">01 / Account &amp; Storage</span>
              <span className="text-text-muted">{isAdmin ? 'Administrator' : 'Registered User'}</span>
            </div>
            <h1 id="account-heading" className="text-headline-lg font-bold tracking-tight text-text-primary">
              Account Settings
            </h1>
            <p className="max-w-xl text-body-md text-text-secondary">
              Manage your identity, active session, and the datasets stored in your Cloudflare R2 vault.
            </p>
          </div>
          <Badge variant="success" dot className="self-start sm:self-auto">
            Cloudflare R2 Synced
          </Badge>
        </div>
      </m.div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <m.div variants={staggerContainer(0.07)} className="space-y-6">
          <StaggerItem variants={fadeUp}>
            <Card className="transition-shadow duration-300 hover:shadow-card-hover">
            <CardHeader className="gap-2">
              <span className="text-label-sm uppercase tracking-wider text-text-muted">Identity</span>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <CardTitle>{isGoogle ? 'Google Account Profile' : 'Administrator Profile'}</CardTitle>
                <Badge variant={isGoogle ? 'success' : 'neutral'}>
                  {isGoogle ? (
                    <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  ) : (
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  {isGoogle ? 'Google-Linked' : 'Password-Managed'}
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex items-center gap-3.5">
                {profile.avatarUrl ? (
                  <img
                    src={profile.avatarUrl}
                    alt=""
                    className="h-14 w-14 rounded-full border border-border-subtle object-cover ring-2 ring-brand-primary-border ring-offset-2 ring-offset-surface-primary"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span
                    className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-brand text-lg font-semibold text-text-inverse ring-2 ring-brand-primary-border ring-offset-2 ring-offset-surface-primary"
                    aria-hidden="true"
                  >
                    {initial}
                  </span>
                )}
                <div className="min-w-0">
                  <p className="truncate text-headline-sm font-semibold text-text-primary">{displayName}</p>
                  <p className="truncate text-body-sm text-text-secondary">{profile.email || '—'}</p>
                  <p className="mt-0.5 flex items-center gap-1 text-label-sm text-text-muted">
                    <Lock className="h-3 w-3" aria-hidden="true" />
                    {isGoogle ? 'Managed by Google Account' : 'Managed by server environment'}
                  </p>
                </div>
              </div>

              <dl className="grid gap-4 sm:grid-cols-2">
                <ReadOnlyField label="Full Name" value={profile.name} />
                <ReadOnlyField label="Email Address" value={profile.email} />
              </dl>

              <p className="flex items-start gap-2 rounded-lg border border-brand-primary-border bg-brand-primary-soft/50 p-3 text-body-sm text-text-secondary">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                {isGoogle
                  ? 'Profile details are read-only and managed directly through your linked Google Account.'
                  : 'Admin credentials are managed through the server environment and cannot be edited here.'}
              </p>
            </CardContent>
            </Card>
          </StaggerItem>

          <StaggerItem variants={fadeUp}>
            <Card className="transition-shadow duration-300 hover:shadow-card-hover">
            <CardHeader className="gap-2">
              <span className="text-label-sm uppercase tracking-wider text-text-muted">Security &amp; Access</span>
              <CardTitle>Session Management</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-body-sm text-text-secondary">
                  {sessions.length} active device session{sessions.length === 1 ? '' : 's'} on your account.
                </p>
                <Badge variant="neutral">
                  {sessions.length} Device{sessions.length === 1 ? '' : 's'}
                </Badge>
              </div>

              <ul className="space-y-2.5">
                {sessions.map((entry) => {
                  const DeviceIcon = isMobileDevice(entry.device) ? Smartphone : Monitor;
                  const revoking = revokingSid === entry.id;

                  return (
                    <li
                      key={entry.id}
                      className={cn(
                        'flex items-center gap-3 rounded-xl border p-3.5 transition-[border-color,background-color] duration-200',
                        entry.current
                          ? 'border-brand-primary-border bg-brand-primary-soft/40'
                          : 'border-border-subtle bg-surface-app hover:border-brand-primary-border hover:bg-brand-primary-soft/30',
                      )}
                    >
                      <span
                        className={cn(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                          entry.current
                            ? 'border-brand-primary-border bg-brand-primary-soft text-brand-primary'
                            : 'border-border-subtle bg-surface-primary text-text-secondary',
                        )}
                        aria-hidden="true"
                      >
                        <DeviceIcon className="h-5 w-5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-label-lg font-semibold text-text-primary">
                          <span className="truncate">{entry.device}</span>
                          {entry.current ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-success-bg px-2 py-0.5 text-label-sm font-medium text-success-text">
                              <span className="h-1.5 w-1.5 rounded-full bg-success-dot" aria-hidden="true" />
                              Active Now
                            </span>
                          ) : (
                            <span className="inline-flex items-center rounded-full bg-surface-secondary px-2 py-0.5 text-label-sm font-medium text-text-secondary">
                              Other Device
                            </span>
                          )}
                        </p>
                        <p className="mt-0.5 truncate text-body-sm text-text-secondary">
                          Session fdc_{entry.shortId || 'transient'} •{' '}
                          {entry.current
                            ? `Authenticated via ${isGoogle ? 'Google OAuth' : 'admin credentials'}`
                            : `Last active ${formatLastActive(entry.lastSeenAt)}`}
                        </p>
                      </div>
                      {!entry.current ? (
                        <Button
                          variant="outline"
                          size="small"
                          onClick={() => handleRevokeSession(entry.id)}
                          disabled={revoking || revokingOthers}
                          aria-label={`Revoke session on ${entry.device}`}
                        >
                          {revoking ? (
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                          ) : (
                            <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                          )}
                          Revoke
                        </Button>
                      ) : null}
                    </li>
                  );
                })}
              </ul>

              <div className="flex flex-wrap gap-2">
                <Button variant="outline" onClick={handleSignOut} disabled={signingOut}>
                  {signingOut ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
                  )}
                  Sign Out of Current Device
                </Button>
                <Button
                  variant="outline"
                  onClick={handleRevokeOthers}
                  disabled={revokingOthers || Boolean(revokingSid) || otherSessions.length === 0}
                >
                  {revokingOthers ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ShieldOff className="mr-2 h-4 w-4" aria-hidden="true" />
                  )}
                  Sign Out All Other Devices
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setSignOutAllOpen(true)}
                  disabled={signingOut || revokingOthers || Boolean(revokingSid)}
                >
                  <ShieldAlert className="mr-2 h-4 w-4" aria-hidden="true" />
                  Sign Out Everywhere
                </Button>
              </div>

              <p className="flex items-start gap-2 text-label-sm leading-5 text-text-muted">
                <Shield className="mt-0.5 h-4 w-4 shrink-0 text-brand-secondary" aria-hidden="true" />
                Each browser keeps its own session. Revoke any device you no longer recognise; the current
                device stays signed in.
              </p>
            </CardContent>
            </Card>
          </StaggerItem>
        </m.div>

        <m.div variants={staggerContainer(0.07)} className="space-y-6">
          <StaggerItem variants={fadeUp}>
            <Card className="transition-shadow duration-300 hover:shadow-card-hover">
            <CardHeader className="gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-label-sm uppercase tracking-wider text-text-muted">Object Storage</span>
                <Badge className="border-brand-secondary-border bg-brand-secondary-soft text-brand-secondary-dark">
                  R2 Bucket
                </Badge>
              </div>
              <CardTitle>Cloudflare R2 Usage</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="flex flex-wrap items-center gap-5">
                <div
                  className="relative h-28 w-28 shrink-0 rounded-full"
                  style={{
                    background: `conic-gradient(from -90deg, #5145E5 0%, #7C3AED ${donutStop}%, #E6E8F0 ${donutStop}%, #E6E8F0 100%)`,
                  }}
                  role="img"
                  aria-label={`${percentLabel}% of ${formatBytes(quota)} storage quota used`}
                >
                  <div className="absolute inset-[10px] flex flex-col items-center justify-center rounded-full bg-surface-primary">
                    <span className="text-headline-sm font-bold tabular-nums text-text-primary">{percentLabel}%</span>
                    <span className="text-label-sm text-text-muted">of {formatBytes(quota)}</span>
                  </div>
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-label-sm uppercase tracking-wider text-text-muted">Total Storage Used</p>
                  <p className="mt-0.5 text-headline-lg font-bold tabular-nums text-text-primary">
                    {formatBytes(used)}
                    <span className="ml-1 text-body-md font-normal text-text-muted">/ {formatBytes(quota)}</span>
                  </p>
                  <p className="mt-1 text-body-sm text-text-secondary">
                    {percentLabel}% quota used • {storage.historyCount ?? 0}/{storage.historyLimit ?? 10}{' '}
                    history records • {storage.objectCount} total objects persisted
                  </p>
                </div>
              </div>

              <Progress value={percent} aria-label="Cloudflare R2 storage usage" />

              <div className="grid grid-cols-2 gap-3">
                <StorageTile
                  icon={UploadCloud}
                  label="Originals"
                  count={storage.originalCount || 0}
                  detail={`${formatBytes(storage.originalBytes)} active`}
                />
                <StorageTile
                  icon={Database}
                  label="Converted"
                  tone="bg-brand-secondary-soft text-brand-secondary"
                  count={storage.outputCount || 0}
                  detail={`${formatBytes(storage.outputBytes)} outputs`}
                />
              </div>

              <div className="flex items-start gap-2.5 rounded-xl border border-brand-primary-border bg-brand-primary-soft/50 p-3.5">
                <InfinityIcon className="mt-0.5 h-5 w-5 shrink-0 text-brand-primary" aria-hidden="true" />
                <div>
                  <p className="text-label-lg font-semibold text-text-primary">No Auto-Expiry Policy</p>
                  <p className="mt-0.5 text-body-sm text-text-secondary">
                    Your original datasets and converted outputs remain stored in Cloudflare R2 indefinitely
                    until you manually delete them or close your account.
                  </p>
                </div>
              </div>
            </CardContent>
            </Card>
          </StaggerItem>

          {!isAdmin ? (
            <StaggerItem variants={fadeUp}>
              <ReportProblemCard />
            </StaggerItem>
          ) : null}

          {!isAdmin ? (
            <StaggerItem variants={fadeUp}>
              <Card className="border-error-border transition-shadow duration-300 hover:shadow-card-hover">
                <CardHeader className="gap-2">
                  <span className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-error-text">
                    <ShieldAlert className="h-4 w-4" aria-hidden="true" />
                    Danger Zone
                  </span>
                  <CardTitle>Permanent Account Self-Deletion</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-body-md text-text-secondary">
                    Deleting your account is irreversible. It requires fresh Google re-authentication and
                    explicit final confirmation, permanently erasing your profile, conversion history, and all
                    Cloudflare R2 files.
                  </p>
                  <Button variant="danger" onClick={() => setDeleteOpen(true)}>
                    <Trash2 className="mr-2 h-4 w-4" aria-hidden="true" />
                    Delete Account
                  </Button>
                </CardContent>
              </Card>
            </StaggerItem>
          ) : null}
        </m.div>
      </div>

      <Dialog open={signOutAllOpen} onOpenChange={(next) => !signingOutAll && setSignOutAllOpen(next)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <span className="mb-1 flex h-11 w-11 items-center justify-center rounded-full bg-brand-primary-soft text-brand-primary">
              <ShieldAlert className="h-5 w-5" aria-hidden="true" />
            </span>
            <DialogTitle className="text-headline-sm">Sign out of every device?</DialogTitle>
            <DialogDescription>
              This ends your session on this device and revokes all other active device sessions. You will
              need to sign in with Google again to continue.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" onClick={() => setSignOutAllOpen(false)} disabled={signingOutAll}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleSignOutEverywhere} disabled={signingOutAll}>
              {signingOutAll ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <LogOut className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Sign Out Everywhere
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {!isAdmin ? (
        <DeleteAccountDialog
          open={deleteOpen}
          onOpenChange={setDeleteOpen}
          account={account}
          onDeleted={() => navigate('/', { replace: true })}
        />
      ) : null}
    </m.section>
  );
}