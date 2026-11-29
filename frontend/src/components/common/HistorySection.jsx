import { m } from 'motion/react';
import { ArrowRight, ArrowUpRight, Clock, FileSpreadsheet, FileJson } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { Reveal, Stagger, StaggerItem } from '@/motion/Reveal.jsx';
import { DURATION, EASE } from '@/motion/tokens.js';
import { fadeUp } from '@/motion/variants.js';

/**
 * Recent conversions preview (PRD §3.7, TRD §22).
 */
export function HistorySection() {
  const navigate = useNavigate();
  const conversions = [
    {
      id: '1',
      fileName: 'budget_2024.xlsx',
      date: '2026-11-20',
      format: 'xlsx to json',
      toJson: true,
    },
    {
      id: '2',
      fileName: 'sales_data.json',
      date: '2026-11-19',
      format: 'json to xlsx',
      toJson: false,
    },
    {
      id: '3',
      fileName: 'inventory.xls',
      date: '2026-11-18',
      format: 'xls to json',
      toJson: true,
    },
  ];

  return (
    <section aria-labelledby="recent-heading" className="mx-auto max-w-5xl">
      <Reveal>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-label-sm uppercase tracking-[0.14em] text-brand-secondary">
              Your workspace
            </p>
            <h2 id="recent-heading" className="mt-2 text-headline-md text-text-primary sm:text-headline-lg">
              Recent conversions
            </h2>
            <p className="mt-2 text-body-md text-text-secondary">
              Signed-in users can reopen any converted output from history.
            </p>
          </div>
          <Link
            to="/history"
            className="group inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg px-2 py-1 text-label-lg font-medium text-brand-primary transition-colors duration-200 hover:text-text-link-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 sm:self-auto"
          >
            View all history
            <ArrowUpRight
              className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>

        <Stagger className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {conversions.map((conversion) => {
            const Icon = conversion.toJson ? FileJson : FileSpreadsheet;
            return (
              <StaggerItem key={conversion.id} variants={fadeUp} className="h-full">
                <m.div
                  whileHover={{ y: -4 }}
                  transition={{ duration: DURATION.base, ease: EASE }}
                  className="group flex h-full flex-col rounded-xl border border-border-subtle bg-surface-primary p-4 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:shadow-card-hover"
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary transition-colors duration-300 group-hover:bg-gradient-brand group-hover:text-white">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <h3 className="truncate text-label-lg font-semibold text-text-primary">
                        {conversion.fileName}
                      </h3>
                      <p className="mt-0.5 text-label-sm uppercase tracking-wider text-text-muted">
                        {conversion.format}
                      </p>
                    </div>
                  </div>
                  <p className="mt-3 border-t border-border-subtle pt-3 text-label-md text-text-muted">
                    {conversion.date}
                  </p>
                </m.div>
              </StaggerItem>
            );
          })}
          {conversions.length === 0 && (
            <div className="col-span-full text-center text-text-muted">
              <Clock className="mx-auto mb-2 h-6 w-6 opacity-50" aria-hidden="true" />
              <p>No conversions yet.</p>
              <Button size="small" variant="outline" onClick={() => navigate('/converter')}>
                <ArrowRight className="mr-2 h-4 w-4" aria-hidden="true" />
                Convert File
              </Button>
            </div>
          )}
        </Stagger>
      </Reveal>
    </section>
  );
}