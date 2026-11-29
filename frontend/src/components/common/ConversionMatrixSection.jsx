import { Reveal } from '@/motion/Reveal.jsx';
import { ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { CONVERSION_MATRIX } from '@/components/common/landing.js';

export function ConversionMatrixSection() {
  return (
    <section aria-labelledby="matrix-heading" className="mx-auto max-w-5xl">
      <Reveal className="rounded-2xl border border-border-subtle bg-surface-primary p-6 shadow-card sm:p-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-label-sm uppercase tracking-[0.14em] text-brand-secondary">
              Supported conversions
            </p>
            <h2 id="matrix-heading" className="mt-2 text-headline-md text-text-primary sm:text-headline-lg">
              Every direction, one pipeline
            </h2>
            <p className="mt-2 max-w-2xl text-body-md leading-relaxed text-text-secondary">
              Every supported direction uses the same validation and verification pipeline. Output
              formats preserve the data and structure described below.
            </p>
          </div>
          <Link
            to="/converter"
            className="group inline-flex shrink-0 items-center gap-1.5 self-start rounded-lg border border-border-subtle bg-surface-secondary px-4 py-2 text-label-lg font-medium text-text-primary transition-[background-color,border-color,color] duration-200 hover:border-brand-primary-border hover:bg-brand-primary-soft hover:text-brand-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary/40 sm:self-auto"
          >
            Start a conversion
            <ArrowUpRight
              className="h-4 w-4 transition-transform duration-200 group-hover:-translate-y-0.5 group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>
        </div>

        <div className="mt-6 overflow-hidden rounded-xl border border-border-subtle">
          {/* Cells stack on phones; explicit roles keep table semantics when display changes. */}
          <table role="table" className="w-full border-collapse text-left">
            <caption className="sr-only">
              Supported input formats, output formats, and conversion notes
            </caption>
            <thead className="sr-only sm:not-sr-only">
              <tr className="border-b border-border-subtle bg-surface-secondary">
                <th
                  scope="col"
                  role="columnheader"
                  className="px-4 py-3 text-label-sm uppercase tracking-wider text-text-muted sm:w-[26%] sm:px-5"
                >
                  Input
                </th>
                <th
                  scope="col"
                  role="columnheader"
                  className="px-4 py-3 text-label-sm uppercase tracking-wider text-text-muted sm:w-[28%] sm:px-5"
                >
                  Output
                </th>
                <th
                  scope="col"
                  role="columnheader"
                  className="px-4 py-3 text-label-sm uppercase tracking-wider text-text-muted sm:px-5"
                >
                  Notes
                </th>
              </tr>
            </thead>
            <tbody role="rowgroup">
              {CONVERSION_MATRIX.map((row) => (
                <tr
                  key={`${row.from}-${row.to}`}
                  role="row"
                  className="group block border-b border-border-subtle transition-colors duration-200 last:border-b-0 hover:bg-surface-secondary/70 sm:table-row"
                >
                  <td
                    role="cell"
                    className="block px-4 pb-1.5 pt-4 align-top sm:table-cell sm:px-5 sm:py-4"
                  >
                    <span className="text-label-sm uppercase tracking-wider text-text-muted sm:hidden">
                      From
                    </span>
                    <span className="block text-body-sm font-medium text-text-primary">
                      {row.from}
                    </span>
                  </td>
                  <td
                    role="cell"
                    className="block px-4 pb-1.5 pt-3 align-top sm:table-cell sm:px-5 sm:py-4"
                  >
                    <span className="mb-1 text-label-sm uppercase tracking-wider text-text-muted sm:hidden">
                      To
                    </span>
                    <span className="inline-flex rounded-md bg-brand-primary-soft px-2 py-1 text-label-md font-semibold text-brand-primary transition-[background-image,color] duration-300 group-hover:bg-gradient-brand group-hover:text-white">
                      {row.to}
                    </span>
                  </td>
                  <td
                    role="cell"
                    className="block px-4 pb-4 pt-3 align-top sm:table-cell sm:px-5 sm:py-4"
                  >
                    <span className="mb-1 text-label-sm uppercase tracking-wider text-text-muted sm:hidden">
                      Notes
                    </span>
                    <span className="block text-body-sm leading-relaxed text-text-secondary">
                      {row.notes}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Reveal>
    </section>
  );
}