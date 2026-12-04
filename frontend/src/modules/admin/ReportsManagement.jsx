import { useEffect, useState } from 'react';
import { m } from 'motion/react';
import { ChevronLeft, ChevronRight, FileWarning, Loader2, RefreshCw, Search } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Card } from '@/components/ui/card.jsx';
import { Input } from '@/components/ui/input.jsx';
import { Label } from '@/components/ui/label.jsx';
import { Select } from '@/components/ui/select.jsx';
import { Skeleton } from '@/components/ui/skeleton.jsx';
import { Textarea } from '@/components/ui/textarea.jsx';
import { EmptyState } from '@/components/ui/empty-state.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.jsx';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx';
import { adminApi } from '@/modules/admin/admin.api.js';
import { formatDateTime } from '@/modules/admin/admin.format.js';
import { DURATION, EASE, DISTANCE } from '@/motion/tokens.js';
import { cn } from '@/components/ui/utils.js';

const STATUS_TABS = [
  { id: 'all', label: 'All' },
  { id: 'open', label: 'Open' },
  { id: 'in_review', label: 'In review' },
  { id: 'resolved', label: 'Resolved' },
  { id: 'dismissed', label: 'Dismissed' },
];

const STATUS_STYLES = {
  open: 'border-warning-border bg-warning-bg text-warning-text',
  in_review: 'border-processing-border bg-processing-bg text-processing-text',
  resolved: 'border-success-border bg-success-bg text-success-text',
  dismissed: 'border-border-subtle bg-surface-secondary text-text-muted',
};

const STATUS_LABELS = {
  open: 'Open',
  in_review: 'In review',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
};

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

/**
 * Admin report triage (PRD §8.4, TRD §10.7.E): lists user-submitted issues and
 * updates status + notes with pagination.
 */
export function AdminReportsPage() {
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20, counts: {} });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [selected, setSelected] = useState(null);
  const [draftStatus, setDraftStatus] = useState('open');
  const [draftNotes, setDraftNotes] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setPage(1);
  }, [status]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    adminApi
      .getReports({ status, page })
      .then((response) => {
        if (!cancelled) setData(response.data);
      })
      .catch((fetchError) => {
        if (!cancelled) setError(fetchError.message || 'Reports could not be loaded.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [status, page, reloadKey]);

  function openReport(report) {
    setSelected(report);
    setDraftStatus(report.status);
    setDraftNotes(report.adminNotes || '');
  }

  async function saveReport() {
    if (!selected) return;
    setSaving(true);
    try {
      const response = await adminApi.updateReport(selected.id, {
        status: draftStatus,
        ...(draftNotes.trim() ? { adminNotes: draftNotes.trim() } : {}),
      });
      const updated = response.data;
      setData((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === updated.id ? updated : item)),
      }));
      setSelected(updated);
      toast.success('Report updated.');
      setReloadKey((key) => key + 1);
    } catch (saveError) {
      toast.error(saveError.message || 'The report could not be updated.');
    } finally {
      setSaving(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(data.total / (data.pageSize || 20)));
  const counts = data.counts || {};

  return (
    <m.div variants={pageContainer} initial="hidden" animate="visible" className="space-y-6">
      <m.div variants={pageItem} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label-sm uppercase tracking-wider text-text-muted">Support</p>
          <h1 className="text-headline-lg font-bold text-text-primary">Reports</h1>
          <p className="mt-1 text-body-sm text-text-secondary">
            User-submitted issues with triage status and admin notes.
          </p>
        </div>
        <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
          <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
          Refresh
        </Button>
      </m.div>

      <m.div variants={pageItem} className="flex flex-wrap gap-2">
        {STATUS_TABS.map((tab) => {
          const count = tab.id === 'all' ? data.total : counts[tab.id] || 0;
          const active = status === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatus(tab.id)}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-label-lg transition-colors duration-150',
                active
                  ? 'border-brand-primary-border bg-brand-primary-soft text-brand-primary'
                  : 'border-border-subtle bg-surface-primary text-text-secondary hover:border-brand-primary-border hover:text-brand-primary',
              )}
              aria-pressed={active}
            >
              {tab.label}
              <span className="ml-2 rounded-full bg-surface-secondary px-1.5 text-label-sm tabular-nums">
                {count}
              </span>
            </button>
          );
        })}
      </m.div>

      <m.div variants={pageItem}>
        <Card className="overflow-hidden">
          {loading ? (
            <div className="space-y-3 p-6">
              {Array.from({ length: 5 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={FileWarning}
              title="Reports could not be loaded"
              description={error}
              action={
                <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)}>
                  Try again
                </Button>
              }
            />
          ) : data.items.length === 0 ? (
            <EmptyState
              icon={Search}
              title="No reports in this view"
              description="User-submitted issues will appear here for triage."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Submitted</TableHead>
                  <TableHead>User</TableHead>
                  <TableHead>Subject</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((report) => (
                  <TableRow key={report.id}>
                    <TableCell className="whitespace-nowrap text-text-secondary">
                      {formatDateTime(report.createdAt)}
                    </TableCell>
                    <TableCell>
                      <span className="text-text-primary">{report.user?.email || report.userId || '—'}</span>
                      {report.user?.name ? (
                        <span className="block text-label-sm text-text-muted">{report.user.name}</span>
                      ) : null}
                    </TableCell>
                    <TableCell className="max-w-[22rem]">
                      <span className="table-cell truncate text-text-primary">{report.subject}</span>
                      <span className="block truncate text-label-sm text-text-muted">{report.message}</span>
                    </TableCell>
                    <TableCell>
                      <Badge className={STATUS_STYLES[report.status] || STATUS_STYLES.dismissed}>
                        {STATUS_LABELS[report.status] || report.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="outline" size="small" onClick={() => openReport(report)}>
                        Review
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-body-sm text-text-muted">
            {data.total} report{data.total === 1 ? '' : 's'} · page {data.page || page} of {totalPages}
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="small"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={loading || page <= 1}
            >
              <ChevronLeft className="mr-1 h-4 w-4" aria-hidden="true" />
              Previous
            </Button>
            <Button
              variant="outline"
              size="small"
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
              disabled={loading || page >= totalPages}
            >
              Next
              <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
            </Button>
          </div>
        </div>
      </m.div>

      <Dialog open={Boolean(selected)} onOpenChange={(next) => !saving && !next && setSelected(null)}>
        <DialogContent className="max-w-xl">
          <DialogHeader>
            <DialogTitle>{selected?.subject || 'Report'}</DialogTitle>
            <DialogDescription>
              {selected?.user?.email || selected?.userId || 'User'} · submitted{' '}
              {selected ? formatDateTime(selected.createdAt) : '—'}
            </DialogDescription>
          </DialogHeader>

          {selected ? (
            <div className="space-y-4">
              <div className="max-h-48 overflow-y-auto whitespace-pre-wrap rounded-xl border border-border-subtle bg-surface-secondary p-3.5 text-body-sm text-text-secondary">
                {selected.message}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="report-status">Status</Label>
                <Select
                  id="report-status"
                  value={draftStatus}
                  onChange={(event) => setDraftStatus(event.target.value)}
                >
                  <option value="open">Open</option>
                  <option value="in_review">In review</option>
                  <option value="resolved">Resolved</option>
                  <option value="dismissed">Dismissed</option>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="report-notes">Admin notes</Label>
                <Textarea
                  id="report-notes"
                  rows={4}
                  maxLength={2000}
                  value={draftNotes}
                  placeholder="Internal notes about this report (visible only to admins)."
                  onChange={(event) => setDraftNotes(event.target.value)}
                />
              </div>
            </div>
          ) : null}

          <DialogFooter className="gap-2 sm:space-x-0">
            <Button variant="outline" onClick={() => setSelected(null)} disabled={saving}>
              Close
            </Button>
            <Button onClick={saveReport} disabled={saving || !selected}>
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              Save changes
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </m.div>
  );
}
