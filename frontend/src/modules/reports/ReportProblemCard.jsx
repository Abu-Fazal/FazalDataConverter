import { useEffect, useState } from 'react';
import { Bug, ChevronRight, Loader2, Send, ShieldQuestion } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge.jsx';
import { Button } from '@/components/ui/button.jsx';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card.jsx';
import { Input } from '@/components/ui/input.jsx';
import { Label } from '@/components/ui/label.jsx';
import { Textarea } from '@/components/ui/textarea.jsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.jsx';
import { reportsApi } from '@/modules/reports/reports.api.js';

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

function formatDate(value) {
  if (!value) return '—';
  return new Date(value).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

/**
 * User-facing issue report form (PRD §8.4). Submissions land in the Admin
 * console triage list; the card lists the user's latest reports and statuses.
 */
export function ReportProblemCard() {
  const [reports, setReports] = useState([]);
  const [open, setOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let active = true;
    reportsApi
      .mine()
      .then((response) => {
        if (active) setReports(response?.data || []);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  async function handleSubmit(event) {
    event.preventDefault();
    if (subject.trim().length < 3) {
      toast.error('Add a short subject (at least 3 characters).');
      return;
    }
    if (message.trim().length < 10) {
      toast.error('Describe the issue in at least 10 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await reportsApi.submit({ subject: subject.trim(), message: message.trim() });
      setReports((current) => [response.data, ...current]);
      setOpen(false);
      setSubject('');
      setMessage('');
      toast.success('Report submitted. The admin team will review it.');
    } catch (error) {
      toast.error(error.message || 'The report could not be submitted.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="transition-shadow duration-300 hover:shadow-card-hover">
      <CardHeader className="gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-label-sm uppercase tracking-wider text-text-muted">Support</span>
          <Badge className="border-brand-primary-border bg-brand-primary-soft text-brand-primary">
            <ShieldQuestion className="mr-1 h-3.5 w-3.5" aria-hidden="true" />
            Admin triage
          </Badge>
        </div>
        <CardTitle>Report a Problem</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-body-sm text-text-secondary">
          Found a conversion bug or a data issue? Send a report and track its status here.
        </p>

        {reports.length > 0 ? (
          <ul className="space-y-2">
            {reports.slice(0, 3).map((report) => (
              <li
                key={report.id}
                className="flex items-center justify-between gap-3 rounded-xl border border-border-subtle bg-surface-secondary px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="truncate text-label-lg text-text-primary">{report.subject}</p>
                  <p className="text-label-sm text-text-muted">Submitted {formatDate(report.createdAt)}</p>
                </div>
                <Badge className={STATUS_STYLES[report.status] || STATUS_STYLES.dismissed}>
                  {STATUS_LABELS[report.status] || report.status}
                </Badge>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex items-start gap-2.5 rounded-xl border border-border-subtle bg-surface-secondary p-3.5">
            <Bug className="mt-0.5 h-5 w-5 shrink-0 text-text-muted" aria-hidden="true" />
            <p className="text-body-sm text-text-secondary">No reports submitted yet.</p>
          </div>
        )}

        <Button variant="outline" onClick={() => setOpen(true)}>
          <Bug className="mr-2 h-4 w-4" aria-hidden="true" />
          Report a problem
          <ChevronRight className="ml-1 h-4 w-4" aria-hidden="true" />
        </Button>
      </CardContent>

      <Dialog open={open} onOpenChange={(next) => !submitting && setOpen(next)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Report a problem</DialogTitle>
            <DialogDescription>
              Include what you were converting and what went wrong. Reports are visible to the admin team
              and appear in your list with a triage status.
            </DialogDescription>
          </DialogHeader>

          <form className="space-y-4" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <Label htmlFor="report-subject" required>
                Subject
              </Label>
              <Input
                id="report-subject"
                value={subject}
                maxLength={200}
                placeholder="e.g. JSON export missing a column"
                onChange={(event) => setSubject(event.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-message" required>
                What happened?
              </Label>
              <Textarea
                id="report-message"
                rows={5}
                value={message}
                maxLength={5000}
                placeholder="Describe the steps, the file type and what you expected to see."
                onChange={(event) => setMessage(event.target.value)}
              />
            </div>

            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="outline" onClick={() => setOpen(false)} disabled={submitting}>
                Cancel
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="mr-2 h-4 w-4" aria-hidden="true" />
                )}
                Submit report
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
