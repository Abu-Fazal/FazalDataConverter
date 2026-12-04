import { useEffect, useState } from 'react';
import { m } from 'motion/react';
import { ChevronLeft, ChevronRight, FileWarning, Lock, RefreshCw, Search } from 'lucide-react';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Card } from '@/components/ui/card.jsx';
import { Select } from '@/components/ui/select.jsx';
import { Skeleton } from '@/components/ui/skeleton.jsx';
import { EmptyState } from '@/components/ui/empty-state.jsx';
import { Table, TableHeader, TableBody, TableRow, TableHead, TableCell } from '@/components/ui/table.jsx';
import { adminApi } from '@/modules/admin/admin.api.js';
import { eventLabel, eventTone, formatDateTime } from '@/modules/admin/admin.format.js';
import { DURATION, EASE, DISTANCE } from '@/motion/tokens.js';
import { cn } from '@/components/ui/utils.js';

const RANGE_OPTIONS = [
  { id: 'all', label: 'All time' },
  { id: '24h', label: 'Last 24 hours' },
  { id: '7d', label: 'Last 7 days' },
  { id: '30d', label: 'Last 30 days' },
];

const pageContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.07, delayChildren: 0.04 } },
};

const pageItem = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function summarizeMetadata(metadata = {}) {
  const parts = Object.entries(metadata)
    .filter(([, value]) => value != null && typeof value !== 'object' && value !== '')
    .map(([key, value]) => `${key}: ${value}`);

  if (metadata.filters && typeof metadata.filters === 'object') {
    const active = Object.entries(metadata.filters).filter(
      ([, value]) => value != null && value !== '' && value !== 'all',
    );
    if (active.length) parts.push(`filters: ${active.map(([key, value]) => `${key}=${value}`).join(', ')}`);
  }

  return parts.join(' · ') || '—';
}

/**
 * Read-only audit trail of sensitive admin actions (PRD §8.5, TRD §9.3.7).
 * Entries are append-only; the console never exposes edit or delete controls.
 */
export function AdminAuditPage() {
  const [actionType, setActionType] = useState('all');
  const [range, setRange] = useState('all');
  const [page, setPage] = useState(1);
  const [actionTypes, setActionTypes] = useState([{ id: 'all', label: 'All Actions' }]);
  const [data, setData] = useState({ items: [], total: 0, pageSize: 20 });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    setPage(1);
  }, [actionType, range]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    adminApi
      .getAuditLogs({ actionType, range, page })
      .then((response) => {
        if (cancelled) return;
        setData({
          items: response.data || [],
          total: response.total || 0,
          pageSize: response.pageSize || 20,
        });
        if (Array.isArray(response.actionTypes) && response.actionTypes.length > 0) {
          setActionTypes(response.actionTypes);
        }
      })
      .catch((fetchError) => {
        if (!cancelled) setError(fetchError.message || 'The audit trail could not be loaded.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [actionType, range, page, reloadKey]);

  const totalPages = Math.max(1, Math.ceil(data.total / (data.pageSize || 20)));

  return (
    <m.div variants={pageContainer} initial="hidden" animate="visible" className="space-y-6">
      <m.div variants={pageItem} className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-label-sm uppercase tracking-wider text-text-muted">Governance</p>
          <h1 className="text-headline-lg font-bold text-text-primary">Audit Trail</h1>
          <p className="mt-1 flex items-center gap-2 text-body-sm text-text-secondary">
            <Lock className="h-4 w-4 text-text-muted" aria-hidden="true" />
            Append-only record of sensitive admin actions.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Badge variant="neutral" dot>
            Read-only
          </Badge>
          <Button variant="outline" onClick={() => setReloadKey((key) => key + 1)} disabled={loading}>
            <RefreshCw className={cn('mr-2 h-4 w-4', loading && 'animate-spin')} aria-hidden="true" />
            Refresh
          </Button>
        </div>
      </m.div>

      <m.div variants={pageItem} className="flex flex-wrap items-end gap-3">
        <div className="w-full sm:w-64">
          <label htmlFor="audit-action" className="mb-1.5 block text-label-sm text-text-muted">
            Action
          </label>
          <Select
            id="audit-action"
            value={actionType}
            onChange={(event) => setActionType(event.target.value)}
          >
            {actionTypes.map((action) => (
              <option key={action.id} value={action.id}>
                {action.label}
              </option>
            ))}
          </Select>
        </div>
        <div className="w-full sm:w-52">
          <label htmlFor="audit-range" className="mb-1.5 block text-label-sm text-text-muted">
            Time range
          </label>
          <Select id="audit-range" value={range} onChange={(event) => setRange(event.target.value)}>
            {RANGE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </Select>
        </div>
      </m.div>

      <m.div variants={pageItem}>
        <Card className="overflow-hidden">
          {loading ? (
            <div className="space-y-3 p-6">
              {Array.from({ length: 6 }).map((_, index) => (
                <Skeleton key={index} className="h-12 w-full" />
              ))}
            </div>
          ) : error ? (
            <EmptyState
              icon={FileWarning}
              title="Audit trail unavailable"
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
              title="No audit entries in this view"
              description="Sensitive admin actions appear here as they happen."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Time</TableHead>
                  <TableHead>Action</TableHead>
                  <TableHead>Actor</TableHead>
                  <TableHead>Resource</TableHead>
                  <TableHead>Details</TableHead>
                  <TableHead>IP</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.items.map((entry) => (
                  <TableRow key={entry.id}>
                    <TableCell className="whitespace-nowrap text-text-secondary">
                      {formatDateTime(entry.timestamp)}
                    </TableCell>
                    <TableCell>
                      <Badge variant={eventTone(entry.actionType)}>{eventLabel(entry.actionType)}</Badge>
                    </TableCell>
                    <TableCell className="max-w-[12rem]">
                      <span className="table-cell truncate text-text-primary">{entry.adminEmail || 'System'}</span>
                    </TableCell>
                    <TableCell className="max-w-[12rem]">
                      {entry.resourceType || entry.resourceId ? (
                        <>
                          <span className="block text-text-primary">{entry.resourceType || '—'}</span>
                          {entry.resourceId ? (
                            <span className="block truncate text-label-sm text-text-muted">
                              {entry.resourceId}
                            </span>
                          ) : null}
                        </>
                      ) : (
                        <span className="text-text-muted">—</span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[22rem]">
                      <span className="table-cell truncate text-text-secondary">
                        {summarizeMetadata(entry.metadata)}
                      </span>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-label-sm text-text-muted">
                      {entry.sourceIp || '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <div className="mt-4 flex items-center justify-between">
          <p className="text-body-sm text-text-muted">
            {data.total} entr{data.total === 1 ? 'y' : 'ies'} · page {page} of {totalPages}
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
    </m.div>
  );
}
