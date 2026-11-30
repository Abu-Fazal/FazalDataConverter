import { useEffect, useMemo, useState } from 'react';
import { m } from 'motion/react';
import {
  Activity,
  Clock,
  Cpu,
  HardDrive,
  Layers,
  Loader2,
  RotateCcw,
  Save,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Timer,
  Wrench,
} from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Card } from '@/components/ui/card.jsx';
import { Input } from '@/components/ui/input.jsx';
import { Textarea } from '@/components/ui/textarea.jsx';
import { Switch } from '@/components/ui/switch.jsx';
import { Checkbox } from '@/components/ui/checkbox.jsx';
import { Label } from '@/components/ui/label.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.jsx';
import { MetricCard } from '@/modules/admin/MetricCard.jsx';
import { CHART_COLORS, DonutChart } from '@/modules/admin/charts.jsx';
import { adminApi } from '@/modules/admin/admin.api.js';
import { formatBytes, formatDateTime, percent } from '@/modules/admin/admin.format.js';
import { DURATION, EASE, DISTANCE } from '@/motion/tokens.js';
import { staggerContainer } from '@/motion/variants.js';
import { cn } from '@/components/ui/utils.js';

const NUMERIC_FIELDS = [
  'maxFileSizeMb',
  'smallFileSlaSeconds',
  'largeFileSlaSeconds',
  'memoryLimitMb',
  'maxNestingDepth',
  'quarantineHours',
];

const LIMITS = {
  maxFileSizeMb: { min: 5, max: 50, label: 'Maximum upload size', unit: 'MB', hint: 'Hard cap enforced before processing begins.' },
  smallFileSlaSeconds: { min: 1, max: 300, label: 'Small-file SLA', unit: 'seconds', hint: 'Applies to uploads up to 10 MB.' },
  largeFileSlaSeconds: { min: 5, max: 900, label: 'Large-file SLA', unit: 'seconds', hint: 'Applies to uploads above 10 MB.' },
  memoryLimitMb: { min: 32, max: 4096, label: 'Engine memory ceiling', unit: 'MB', hint: 'Soft alert threshold for the conversion worker.' },
  maxNestingDepth: { min: 1, max: 64, label: 'Maximum JSON nesting depth', unit: 'levels', hint: 'Deeper structures are rejected during validation.' },
  quarantineHours: { min: 1, max: 720, label: 'Failed-file quarantine', unit: 'hours', hint: 'How long failed originals are kept for retry.' },
};

const ICONS = {
  maxFileSizeMb: HardDrive,
  smallFileSlaSeconds: Timer,
  largeFileSlaSeconds: Clock,
  memoryLimitMb: Cpu,
  maxNestingDepth: Layers,
  quarantineHours: ShieldAlert,
};

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function emptyForm() {
  return NUMERIC_FIELDS.reduce((accumulator, field) => ({ ...accumulator, [field]: 0 }), {});
}

function validate(form) {
  const issues = [];
  NUMERIC_FIELDS.forEach((field) => {
    const value = Number(form[field]);
    const limits = LIMITS[field];
    if (!Number.isInteger(value) || value < limits.min || value > limits.max) {
      issues.push(`${limits.label} must be a whole number between ${limits.min} and ${limits.max}.`);
    }
  });
  return issues;
}

function Meter({ label, detail, pct, tone }) {
  const width = Math.min(100, Math.max(0, pct));
  return (
    <div>
      <div className="flex items-center justify-between gap-3 text-body-sm">
        <span className="text-text-secondary">{label}</span>
        <span className="tabular-nums font-medium text-text-primary">{detail}</span>
      </div>
      <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-surface-secondary">
        <m.div
          initial={{ width: 0 }}
          animate={{ width: `${width}%` }}
          transition={{ duration: 0.8, ease: EASE, delay: 0.15 }}
          className={cn('h-full rounded-full', tone)}
        />
      </div>
    </div>
  );
}

function SnapshotRow({ label, children }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg px-2 py-1.5 text-body-sm transition-colors hover:bg-surface-secondary/70">
      <span className="text-text-secondary">{label}</span>
      <span className="text-right font-medium tabular-nums text-text-primary">{children}</span>
    </div>
  );
}

/**
 * System settings, maintenance control, and audit summary (PRD §3.4, §3.7).
 */
export function AdminSettingsPage() {
  const [config, setConfig] = useState(null);
  const [form, setForm] = useState(emptyForm());
  const [messageDraft, setMessageDraft] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [applyingMaintenance, setApplyingMaintenance] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [maintenanceOpen, setMaintenanceOpen] = useState(false);
  const [maintenanceConsent, setMaintenanceConsent] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetConsent, setResetConsent] = useState(false);
  const [issues, setIssues] = useState([]);

  async function loadConfig() {
    setLoading(true);
    setError('');
    try {
      const data = await adminApi.getConfig();
      setConfig(data);
      setForm(NUMERIC_FIELDS.reduce((accumulator, field) => ({ ...accumulator, [field]: data.settings[field] }), {}));
      setMessageDraft(data.settings.maintenanceMessage || '');
      setIssues([]);
    } catch (loadError) {
      setError(loadError.message || 'Could not load system configuration.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadConfig();
  }, []);

  const settings = config?.settings;
  const system = config?.system;
  const maintenance = Boolean(settings?.maintenanceMode);
  const maintenanceDirty = Boolean(
    settings && messageDraft.trim() !== (settings.maintenanceMessage || '').trim(),
  );

  const dirty = useMemo(() => {
    if (!settings) return false;
    return NUMERIC_FIELDS.some((field) => Number(form[field]) !== settings[field]);
  }, [form, settings]);

  function updateField(field, raw) {
    const next = raw === '' ? '' : Number(raw);
    setForm((current) => ({ ...current, [field]: next }));
  }

  async function handleSave() {
    const found = validate(form);
    setIssues(found);
    if (found.length > 0) {
      toast.error('Fix configuration issues', { description: found[0] });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...NUMERIC_FIELDS.reduce((accumulator, field) => ({ ...accumulator, [field]: Number(form[field]) }), {}),
        maintenanceMode: maintenance,
        maintenanceMessage: settings?.maintenanceMessage || messageDraft.trim(),
      };
      const data = await adminApi.saveConfig(payload);
      setConfig((current) => ({ ...current, ...data }));
      setForm(NUMERIC_FIELDS.reduce((accumulator, field) => ({ ...accumulator, [field]: data.settings[field] }), {}));
      toast.success('System configuration saved', {
        description: 'New limits apply to the next conversion job.',
      });
    } catch (saveError) {
      toast.error('Could not save configuration', { description: saveError.message });
    } finally {
      setSaving(false);
    }
  }

  async function handleMaintenanceApply() {
    setApplyingMaintenance(true);
    try {
      const data = await adminApi.setMaintenance(
        !maintenance,
        messageDraft.trim() || settings?.maintenanceMessage,
      );
      setConfig((current) => ({ ...current, ...data }));
      setMessageDraft(data.settings.maintenanceMessage || '');
      toast.success(!maintenance ? 'Maintenance mode enabled' : 'Maintenance mode disabled', {
        description: !maintenance
          ? 'Guests and registered users now receive 503; admins keep full access.'
          : 'Service restored for all users.',
      });
      setMaintenanceOpen(false);
      setMaintenanceConsent(false);
    } catch (maintenanceError) {
      toast.error('Could not change maintenance mode', { description: maintenanceError.message });
    } finally {
      setApplyingMaintenance(false);
    }
  }

  async function handleMessageApply() {
    setApplyingMaintenance(true);
    try {
      const data = await adminApi.setMaintenance(maintenance, messageDraft.trim());
      setConfig((current) => ({ ...current, ...data }));
      setMessageDraft(data.settings.maintenanceMessage || '');
      toast.success('Maintenance message updated', {
        description: maintenance
          ? 'The active maintenance notice now shows the new copy.'
          : 'Stored for the next time maintenance mode is enabled.',
      });
    } catch (messageError) {
      toast.error('Could not update the message', { description: messageError.message });
    } finally {
      setApplyingMaintenance(false);
    }
  }

  async function handleReset() {
    setResetting(true);
    try {
      const data = await adminApi.resetConfig();
      setConfig((current) => ({ ...current, ...data }));
      setForm(NUMERIC_FIELDS.reduce((accumulator, field) => ({ ...accumulator, [field]: data.settings[field] }), {}));
      setMessageDraft(data.settings.maintenanceMessage || '');
      toast.success('Configuration restored to defaults', {
        description: 'All engine limits and maintenance settings were reset.',
      });
      setResetOpen(false);
      setResetConsent(false);
      setIssues([]);
    } catch (resetError) {
      toast.error('Reset failed', { description: resetError.message });
    } finally {
      setResetting(false);
    }
  }

  if (loading && !config) {
    return (
      <div className="flex items-center justify-center py-24" role="status" aria-live="polite">
        <Loader2 className="h-6 w-6 animate-spin text-brand-primary" aria-hidden="true" />
        <span className="sr-only">Loading system configuration</span>
      </div>
    );
  }

  if (error && !config) {
    return (
      <div className="flex flex-col items-center gap-3 rounded-xl border border-error-border bg-error-bg px-4 py-10 text-center">
        <p className="text-body-md font-medium text-error-text">{error}</p>
        <Button size="small" variant="outline" onClick={loadConfig}>
          Retry
        </Button>
      </div>
    );
  }

  const configAge = settings?.updatedAt ? formatDateTime(settings.updatedAt) : 'Factory defaults';

  const memoryLimit = system?.memory?.limitMb || 0;
  const memoryUsed = system?.memory?.usedMb || 0;
  const memoryPct = memoryLimit ? (memoryUsed / memoryLimit) * 100 : 0;
  const memoryTone =
    memoryPct >= 85 ? 'bg-error-dot' : memoryPct >= 70 ? 'bg-warning-dot' : 'bg-gradient-progress';

  return (
    <m.div
      data-motion
      initial="hidden"
      animate="visible"
      variants={pageContainer}
      className="space-y-6"
    >
      <m.section
        variants={pageItem}
        aria-labelledby="settings-title"
        className="relative isolate overflow-hidden rounded-2xl bg-gradient-deep px-5 py-6 text-white shadow-brand-ambient sm:px-7 sm:py-7"
      >
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 bg-gradient-to-tr via-transparent',
            maintenance
              ? 'from-warning/25 to-accent-pink/15'
              : 'from-accent-cyan/25 to-brand-primary/20',
          )}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.06]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '44px 44px',
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-10 -top-12 h-52 w-52 rounded-full bg-white/10 blur-3xl"
        />
        <Wrench
          aria-hidden="true"
          strokeWidth={1}
          className="pointer-events-none absolute -bottom-8 -right-6 h-44 w-44 rotate-6 text-white/10"
        />

        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant={maintenance ? 'warning' : 'success'} dot pulse={maintenance}>
                {maintenance ? 'Maintenance mode active' : 'Operational'}
              </Badge>
              <Badge variant="neutral">PRD §3.4 · PRD §3.7</Badge>
              <span className="text-[11px] text-white/60">
                Last updated: {configAge}
                {settings?.updatedBy ? ` · ${settings.updatedBy}` : ''}
              </span>
            </div>
            <h2 id="settings-title" className="mt-3 text-headline-lg text-white">
              System Configuration &amp; Maintenance
            </h2>
            <p className="mt-1 max-w-2xl text-body-sm leading-relaxed text-white/75">
              Tune engine thresholds and control platform availability. Every configuration change and
              maintenance toggle is written to the immutable security ledger.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="small"
              onClick={() => setResetOpen(true)}
              disabled={saving || resetting}
              className="border-white/25 bg-white/10 text-white hover:bg-white/20 hover:text-white focus-visible:ring-white/70"
            >
              <RotateCcw className="mr-2 h-4 w-4" aria-hidden="true" />
              Reset defaults
            </Button>
            <Button
              size="small"
              onClick={handleSave}
              disabled={saving || !dirty}
              className="bg-surface-primary text-brand-primary-deep shadow-sm hover:bg-surface-secondary"
            >
              {saving ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="mr-2 h-4 w-4" aria-hidden="true" />
              )}
              Save configuration
            </Button>
          </div>
        </div>
      </m.section>

      <m.div
        variants={staggerContainer(0.06)}
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <MetricCard
          label="Maximum upload size"
          value={`${Number(form.maxFileSizeMb) || 0} MB`}
          hint={`Hard cap · allowed ${LIMITS.maxFileSizeMb.min}–${LIMITS.maxFileSizeMb.max} MB`}
          icon={HardDrive}
          tone="brand"
        />
        <MetricCard
          label="SLA targets"
          value={`${Number(form.smallFileSlaSeconds) || 0}s / ${Number(form.largeFileSlaSeconds) || 0}s`}
          hint="Small files / large files"
          icon={Timer}
          tone="info"
        />
        <MetricCard
          label="Engine memory ceiling"
          value={`${Number(form.memoryLimitMb) || 0} MB`}
          hint="Soft alert threshold for workers"
          icon={Cpu}
          tone="success"
        />
        <MetricCard
          label="Failed-file quarantine"
          value={`${Number(form.quarantineHours) || 0}h`}
          hint={`Nesting depth · ${Number(form.maxNestingDepth) || 0} levels`}
          icon={ShieldAlert}
          tone="warning"
        />
      </m.div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-3">
        <m.section
          variants={pageItem}
          aria-labelledby="engine-limits-title"
          className="relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-6 xl:col-span-2"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 top-0 h-0.5 bg-gradient-brand"
          />
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary">
                <SlidersHorizontal className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 id="engine-limits-title" className="text-label-lg font-semibold text-text-primary">
                  Engine limits
                </h3>
                <p className="text-[11px] text-text-muted">Server-enforced and re-validated on every save.</p>
              </div>
            </div>
            {dirty ? <Badge variant="warning">Unsaved changes</Badge> : <Badge variant="neutral">In sync</Badge>}
          </div>

          <div className="mt-5 space-y-6">
            <div className="rounded-xl border border-border-subtle bg-surface-secondary/40 p-4">
              <div className="flex flex-wrap items-end justify-between gap-2">
                <Label htmlFor="max-file-size">Maximum upload size</Label>
                <span className="rounded-lg bg-surface-primary px-2.5 py-1 text-label-lg font-semibold tabular-nums text-brand-primary shadow-sm">
                  {Number(form.maxFileSizeMb) || 0} MB
                </span>
              </div>
              <input
                id="max-file-size"
                type="range"
                min={LIMITS.maxFileSizeMb.min}
                max={LIMITS.maxFileSizeMb.max}
                step={1}
                value={Number(form.maxFileSizeMb) || LIMITS.maxFileSizeMb.min}
                onChange={(event) => updateField('maxFileSizeMb', event.target.value)}
                aria-valuetext={`${Number(form.maxFileSizeMb) || 0} megabytes`}
                className="mt-3 h-2 w-full cursor-pointer appearance-none rounded-full bg-gradient-to-r from-brand-primary to-brand-secondary accent-brand-primary"
              />
              <div className="mt-1 flex justify-between text-[11px] text-text-muted">
                <span>{LIMITS.maxFileSizeMb.min} MB</span>
                <span>{LIMITS.maxFileSizeMb.max} MB hard cap</span>
              </div>
              <p className="mt-1 text-[11px] text-text-muted">{LIMITS.maxFileSizeMb.hint}</p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {NUMERIC_FIELDS.filter((field) => field !== 'maxFileSizeMb').map((field) => {
                const limits = LIMITS[field];
                const Icon = ICONS[field];
                return (
                  <div
                    key={field}
                    className="rounded-xl border border-border-subtle bg-surface-secondary/40 p-3 transition-colors hover:border-brand-primary-surface hover:bg-surface-secondary/70"
                  >
                    <Label htmlFor={`field-${field}`} className="flex items-center gap-1.5">
                      <Icon size={14} className="text-text-muted" aria-hidden="true" />
                      {limits.label}
                    </Label>
                    <div className="mt-1.5 flex items-center gap-2">
                      <Input
                        id={`field-${field}`}
                        type="number"
                        inputMode="numeric"
                        min={limits.min}
                        max={limits.max}
                        step={1}
                        value={form[field]}
                        onChange={(event) => updateField(field, event.target.value)}
                        aria-describedby={`hint-${field}`}
                      />
                      <span className="shrink-0 text-body-sm text-text-muted">{limits.unit}</span>
                    </div>
                    <p id={`hint-${field}`} className="mt-1 text-[11px] text-text-muted">
                      {limits.hint} Allowed {limits.min}–{limits.max}.
                    </p>
                  </div>
                );
              })}
            </div>

            {issues.length > 0 ? (
              <ul className="space-y-1 rounded-lg border border-error-border bg-error-bg px-3 py-2 text-body-sm text-error-text">
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </m.section>

        <div className="space-y-6">
          <m.section
            variants={pageItem}
            aria-labelledby="maintenance-title"
            className={cn(
              'relative overflow-hidden rounded-2xl border bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover',
              maintenance ? 'border-warning-border' : 'border-border-subtle',
            )}
          >
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute inset-x-0 top-0 h-0.5',
                maintenance ? 'bg-warning-dot' : 'bg-gradient-aurora',
              )}
            />
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <span
                  className={cn(
                    'flex h-9 w-9 items-center justify-center rounded-lg',
                    maintenance ? 'bg-warning-bg text-warning-text' : 'bg-brand-primary-soft text-brand-primary',
                  )}
                >
                  <Wrench className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <h3 id="maintenance-title" className="text-label-lg font-semibold text-text-primary">
                    Maintenance mode
                  </h3>
                  <p className="text-[11px] text-text-muted">Requires explicit confirmation</p>
                </div>
              </div>
              <Switch
                checked={maintenance}
                onCheckedChange={() => setMaintenanceOpen(true)}
                aria-label="Toggle maintenance mode"
              />
            </div>
            <p className="mt-2 text-body-sm text-text-secondary">
              When enabled, guests and registered users receive a 503 maintenance response. Admins
              retain full console access.
            </p>

            <div className="mt-4 rounded-lg border border-border-subtle bg-surface-app px-3 py-2 text-[11px] leading-5 text-text-secondary">
              <p>
                Status: <span className="font-semibold text-text-primary">{maintenance ? 'Maintenance' : 'Operational'}</span>
              </p>
              <p>
                Last updated:{' '}
                <span className="font-medium text-text-primary">{configAge}</span>
                {settings?.updatedBy ? ` by ${settings.updatedBy}` : ''}
              </p>
            </div>

            <div className="mt-4">
              <Label htmlFor="maintenance-message">Public maintenance message</Label>
              <Textarea
                id="maintenance-message"
                className="mt-1.5"
                rows={3}
                maxLength={500}
                value={messageDraft}
                onChange={(event) => setMessageDraft(event.target.value)}
                placeholder="Shown to users while maintenance mode is active"
              />
              <div className="mt-1 flex items-center justify-between text-[11px] text-text-muted">
                <span>{maintenanceDirty ? 'Message changed — apply to publish.' : 'Matches the active message.'}</span>
                <span className="tabular-nums">{messageDraft.length}/500</span>
              </div>
              {maintenanceDirty ? (
                <Button
                  size="small"
                  variant="outline"
                  className="mt-3 w-full"
                  onClick={handleMessageApply}
                  disabled={applyingMaintenance || !messageDraft.trim()}
                >
                  {applyingMaintenance ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
                  Save message only
                </Button>
              ) : null}
            </div>

            <Button
              size="small"
              variant={maintenance ? 'secondary' : 'danger'}
              className="mt-4 w-full"
              onClick={() => setMaintenanceOpen(true)}
              disabled={applyingMaintenance}
            >
              {maintenance ? 'Disable maintenance mode' : 'Enable maintenance mode'}
            </Button>
          </m.section>

          <m.section
            variants={pageItem}
            aria-labelledby="snapshot-title"
            className="rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-shadow duration-300 hover:shadow-card-hover"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-accent-cyan-soft text-accent-cyan-dark">
                <Activity className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 id="snapshot-title" className="text-label-lg font-semibold text-text-primary">
                  Live engine snapshot
                </h3>
                <p className="text-[11px] text-text-muted">Read-only runtime telemetry</p>
              </div>
            </div>

            <div className="mt-4 flex items-center gap-4">
              <DonutChart
                segments={[
                  {
                    label: 'Memory',
                    value: Math.min(100, memoryPct),
                    color:
                      memoryPct >= 85
                        ? CHART_COLORS.error
                        : memoryPct >= 70
                          ? CHART_COLORS.warning
                          : CHART_COLORS.cyan,
                  },
                ]}
                total={100}
                size={108}
                thickness={11}
                centerValue={percent(memoryPct)}
                centerLabel="memory"
                ariaLabel={`Engine memory usage ${percent(memoryPct)}`}
              />
              <div className="min-w-0 flex-1">
                <Meter
                  label="Memory (RSS)"
                  detail={`${memoryUsed} / ${memoryLimit} MB`}
                  pct={memoryPct}
                  tone={memoryTone}
                />
                <p className="mt-2 text-[11px] leading-4 text-text-muted">
                  Soft ceiling set to {Number(form.memoryLimitMb) || 0} MB in engine limits.
                </p>
              </div>
            </div>

            <dl className="mt-3 border-t border-border-faint pt-2 text-body-sm">
              <SnapshotRow label="Service status">
                <Badge variant={maintenance ? 'warning' : 'success'} dot>
                  {maintenance ? 'Maintenance' : 'Operational'}
                </Badge>
              </SnapshotRow>
              <SnapshotRow label="Storage used">{formatBytes(system?.storage?.usedBytes)}</SnapshotRow>
              <SnapshotRow label="Active jobs">{system?.activeJobs ?? 0}</SnapshotRow>
              <SnapshotRow label="Last mutation">
                {system?.lastConfigMutation?.at
                  ? `${formatDateTime(system.lastConfigMutation.at)} · ${system.lastConfigMutation.by || 'system'}`
                  : 'None this session'}
              </SnapshotRow>
            </dl>
          </m.section>
        </div>
      </div>

      <m.p
        variants={pageItem}
        className="flex items-start gap-2 rounded-xl border border-info-border bg-info-bg px-4 py-3 text-[11px] leading-5 text-info-text"
      >
        <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
        <span>
          Configuration state {configAge === 'Factory defaults' ? 'uses factory defaults' : `was last updated ${configAge}`}
          {settings?.updatedBy ? ` by ${settings.updatedBy}` : ''}. Limits are validated against the schema on the
          server before they apply.
        </span>
      </m.p>

      <Dialog
        open={maintenanceOpen}
        onOpenChange={(open) => {
          setMaintenanceOpen(open);
          if (!open) setMaintenanceConsent(false);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>{maintenance ? 'Disable maintenance mode?' : 'Enable maintenance mode?'}</DialogTitle>
            <DialogDescription>
              {maintenance
                ? 'All users will immediately regain access to conversion, history, and account features.'
                : 'Guests and registered users will receive a 503 maintenance response. The admin console stays reachable.'}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="rounded-lg border border-border-subtle bg-surface-app px-3 py-2.5 text-body-sm text-text-secondary">
              <p className="text-[11px] uppercase tracking-[0.05em] text-text-muted">Message preview</p>
              <p className="mt-1 text-text-primary">
                {messageDraft.trim() || 'No message set — the default notice will be shown.'}
              </p>
            </div>
            <Checkbox
              id="maintenance-consent"
              checked={maintenanceConsent}
              onChange={(event) => setMaintenanceConsent(event.target.checked)}
              label="I understand the availability impact and want to apply this change."
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setMaintenanceOpen(false);
                setMaintenanceConsent(false);
              }}
              disabled={applyingMaintenance}
            >
              Cancel
            </Button>
            <Button
              variant={maintenance ? 'default' : 'danger'}
              onClick={handleMaintenanceApply}
              disabled={!maintenanceConsent || applyingMaintenance}
            >
              {applyingMaintenance ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {maintenance ? 'Disable maintenance' : 'Enable maintenance'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={resetOpen}
        onOpenChange={(open) => {
          setResetOpen(open);
          if (!open) setResetConsent(false);
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Restore factory defaults?</DialogTitle>
            <DialogDescription>
              All engine limits, the maintenance message, and the maintenance state return to defaults.
              Active jobs are unaffected, and the reset is recorded in the ledger.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="rounded-lg border border-border-subtle bg-surface-app px-3 py-2.5 text-[11px] leading-5 text-text-secondary">
              <p>
                Defaults: {config?.defaults?.maxFileSizeMb} MB cap · {config?.defaults?.smallFileSlaSeconds}s /{' '}
                {config?.defaults?.largeFileSlaSeconds}s SLA · {config?.defaults?.memoryLimitMb} MB memory ·{' '}
                {config?.defaults?.maxNestingDepth} nesting · {config?.defaults?.quarantineHours}h quarantine.
              </p>
            </div>
            <Checkbox
              id="reset-consent"
              checked={resetConsent}
              onChange={(event) => setResetConsent(event.target.checked)}
              label="I understand this overwrites the current configuration."
            />
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => {
                setResetOpen(false);
                setResetConsent(false);
              }}
              disabled={resetting}
            >
              Cancel
            </Button>
            <Button variant="danger" onClick={handleReset} disabled={!resetConsent || resetting}>
              {resetting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Restore defaults
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </m.div>
  );
}
