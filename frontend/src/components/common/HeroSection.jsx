import { m } from 'motion/react';
import {
  ArrowDown,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  History,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { Button } from '@/components/ui/button.jsx';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';

const heroContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } },
};

const heroItem = {
  hidden: { opacity: 0, y: DISTANCE.lg },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

const heroVisual = {
  hidden: { opacity: 0, y: DISTANCE.lg, scale: 0.97 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: DURATION.slow, ease: EASE, delay: 0.25 },
  },
};

const highlights = ['Up to 50 MB per file', 'No macro execution', 'Ownership-checked history'];

/**
 * Home hero (PRD §1.1, §1.2, §3.1).
 * Mount-time staggered entry: every element rises into place on first paint.
 */
export function HeroSection() {
  const navigate = useNavigate();

  return (
    <section
      aria-labelledby="hero-heading"
      className="relative isolate overflow-hidden rounded-2xl border border-border-subtle bg-gradient-lavender px-5 py-14 sm:px-10 sm:py-20"
    >
      <div className="pointer-events-none absolute inset-0 -z-10" aria-hidden="true">
        <div className="absolute -left-28 -top-32 h-72 w-72 rounded-full bg-brand-primary/10 blur-3xl" />
        <div className="absolute -bottom-40 right-0 h-80 w-80 rounded-full bg-accent-pink/10 blur-3xl" />
        <div className="absolute right-1/3 top-0 h-40 w-40 rounded-full bg-accent-cyan/10 blur-2xl" />
      </div>

      <m.div
        data-motion
        initial="hidden"
        animate="visible"
        variants={heroContainer}
        className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14"
      >
        <div className="text-center lg:text-left">
          <m.div variants={heroItem}>
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-primary-border bg-surface-primary/80 px-3.5 py-1.5 text-label-md font-semibold text-brand-primary shadow-sm backdrop-blur">
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              Verified Excel, JSON &amp; BSON conversion
            </span>
          </m.div>

          <m.h1
            id="hero-heading"
            variants={heroItem}
            className="mt-5 text-display-lg-mobile text-text-primary sm:text-display-lg lg:text-[44px] lg:leading-[52px] lg:tracking-[-0.03em] 2xl:text-[52px] 2xl:leading-[60px]"
          >
            Secure Excel &amp; JSON{' '}
            <span className="bg-gradient-brand bg-clip-text text-transparent">Converter</span>
          </m.h1>

          <m.p
            variants={heroItem}
            className="mx-auto mt-4 max-w-xl text-body-md leading-relaxed text-text-secondary sm:text-body-lg lg:mx-0"
          >
            Convert Excel (.xlsx, .xls) to Normal Data JSON or Workbook JSON with metadata, and
            JSON to Excel. Static JS extraction &amp; BSON supported.
          </m.p>

          <m.div
            variants={heroItem}
            className="mt-8 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start"
          >
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
              <Button
                size="large"
                onClick={() => navigate('/converter')}
                className="group w-full rounded-lg bg-gradient-brand px-8 text-base font-semibold text-white shadow-brand-ambient transition-[background-image,box-shadow] duration-300 hover:bg-gradient-brand-hover hover:shadow-violet-ambient focus-visible:ring-brand-primary sm:w-auto"
              >
                Get Started
                <ArrowRight
                  className="ml-2 h-5 w-5 transition-transform duration-300 group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Button>
            </m.div>
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
              <Button
                size="large"
                variant="outline"
                onClick={() => navigate('/history')}
                className="group w-full rounded-lg border-border-strong bg-surface-primary/70 px-7 text-base font-medium backdrop-blur transition-[background-color,border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:bg-surface-primary hover:shadow-card sm:w-auto"
              >
                <History
                  className="mr-2 h-5 w-5 text-brand-primary transition-transform duration-300 group-hover:-rotate-12"
                  aria-hidden="true"
                />
                View History
              </Button>
            </m.div>
          </m.div>

          <m.ul
            variants={heroItem}
            className="mt-7 flex flex-wrap items-center justify-center gap-x-5 gap-y-2 lg:justify-start"
          >
            {highlights.map((text) => (
              <li key={text} className="flex items-center gap-1.5 text-label-md text-text-secondary">
                <CheckCircle2 className="h-4 w-4 text-success-dot" aria-hidden="true" />
                {text}
              </li>
            ))}
          </m.ul>
        </div>

        <m.div variants={heroVisual} className="relative mx-auto hidden w-full max-w-sm lg:block">
          <div
            className="absolute -inset-5 rounded-3xl bg-gradient-brand opacity-[0.08] blur-2xl"
            aria-hidden="true"
          />
          <div className="relative rounded-2xl border border-border-subtle bg-surface-primary/95 p-6 shadow-panel backdrop-blur">
            <div className="flex items-center gap-3">
              <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-success-bg text-success-text">
                <FileSpreadsheet className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-label-sm uppercase tracking-wider text-text-muted">Input</p>
                <p className="text-label-lg font-semibold text-text-primary">inventory.xlsx</p>
              </div>
            </div>

            <div className="my-4 flex items-center justify-center">
              <span className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-primary-soft text-brand-primary">
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </span>
            </div>

            <div className="rounded-xl border border-border-subtle bg-surface-secondary p-4 font-mono text-[12px] leading-relaxed text-text-secondary">
              <p className="text-text-muted">Normal Data JSON</p>
              <pre className="mt-2 overflow-hidden">{`[
  { "sku": "A-104", "qty": 12 },
  { "sku": "B-208", "qty": 7 }
]`}</pre>
            </div>

            <div className="mt-4 flex items-center gap-2 rounded-lg bg-success-bg px-3 py-2 text-label-md text-success-text">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              Every supported element verified
            </div>
          </div>
        </m.div>
      </m.div>
    </section>
  );
}