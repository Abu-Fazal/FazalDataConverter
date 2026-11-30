import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { m, useReducedMotion, useScroll, useSpring } from 'motion/react';
import {
  ArrowRight,
  ArrowUp,
  Ban,
  CalendarDays,
  Check,
  ChevronDown,
  Clock3,
  ListChecks,
  Sparkles,
} from 'lucide-react';
import { Reveal } from '@/motion/Reveal.jsx';
import { scrollToTop as smoothScrollToTop } from '@/motion/SmoothScrollProvider.jsx';
import { cn } from '@/components/ui/utils.js';
import { DURATION, EASE } from '@/motion/tokens.js';

const TONES = [
  {
    bar: 'bg-gradient-brand',
    tile: 'bg-brand-primary-soft text-brand-primary',
    soft: 'border-brand-primary-border bg-brand-primary-soft/60',
    num: 'text-brand-primary',
    hover: 'group-hover:border-brand-primary-border',
  },
  {
    bar: 'bg-gradient-indigo-cyan',
    tile: 'bg-accent-blue-soft text-accent-blue-dark',
    soft: 'border-accent-blue-border bg-accent-blue-soft/60',
    num: 'text-accent-blue-dark',
    hover: 'group-hover:border-accent-blue-border',
  },
  {
    bar: 'bg-gradient-violet-pink',
    tile: 'bg-accent-pink-soft text-accent-pink-dark',
    soft: 'border-accent-pink-border bg-accent-pink-soft/60',
    num: 'text-accent-pink-dark',
    hover: 'group-hover:border-accent-pink-border',
  },
  {
    bar: 'bg-gradient-aurora',
    tile: 'bg-accent-cyan-soft text-accent-cyan-dark',
    soft: 'border-accent-cyan-border bg-accent-cyan-soft/60',
    num: 'text-accent-cyan-dark',
    hover: 'group-hover:border-accent-cyan-border',
  },
];

const heroContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.04 } },
};

const heroItem = {
  hidden: { opacity: 0, y: 18 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

function countWords(sections) {
  return sections.reduce((total, section) => {
    const text = [
      section.title,
      section.summary,
      ...section.body,
      ...(section.points ?? []),
    ].join(' ');
    return total + text.split(/\s+/).filter(Boolean).length;
  }, 0);
}

function useActiveSection(sections) {
  const [activeId, setActiveId] = useState(sections[0]?.id ?? '');

  useEffect(() => {
    const elements = sections
      .map((section) => document.getElementById(section.id))
      .filter(Boolean);
    if (!elements.length || typeof IntersectionObserver === 'undefined') return undefined;

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) setActiveId(entry.target.id);
        });
      },
      { rootMargin: '-120px 0px -60% 0px', threshold: 0 },
    );
    elements.forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [sections]);

  return activeId;
}

function TableOfContents({ sections, activeId, progress, readMinutes, effective }) {
  return (
    <aside aria-label="Reading aids" className="min-w-0 lg:sticky lg:top-24 lg:self-start">
      <nav
        aria-label="On this page"
        className="rounded-2xl border border-border-subtle bg-surface-primary p-4 shadow-card"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 text-label-sm uppercase tracking-wider text-text-muted">
            <ListChecks className="h-4 w-4 text-brand-primary" aria-hidden="true" />
            On this page
          </span>
          <span className="text-label-sm uppercase tracking-wider text-brand-primary">
            {sections.length} sections
          </span>
        </div>

        <div className="mt-3 h-1 overflow-hidden rounded-full bg-surface-tertiary">
          <m.div
            aria-hidden="true"
            style={{ scaleX: progress }}
            className="h-full origin-left rounded-full bg-gradient-progress"
          />
        </div>

        <div className="mt-3 flex gap-2 overflow-x-auto pb-1 lg:hidden" data-lenis-prevent>
          {sections.map((section, index) => {
            const isActive = section.id === activeId;
            return (
              <a
                key={section.id}
                href={`#${section.id}`}
                aria-current={isActive ? 'location' : undefined}
                className={cn(
                  'shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-label-md transition-colors',
                  isActive
                    ? 'border-brand-primary-border bg-brand-primary-soft font-medium text-brand-primary'
                    : 'border-border-subtle bg-surface-secondary text-text-secondary hover:border-brand-primary-border hover:text-text-primary',
                )}
              >
                <span className="tabular-nums">{String(index + 1).padStart(2, '0')}</span>{' '}
                {section.title}
              </a>
            );
          })}
        </div>

        <ol className="mt-2 hidden space-y-0.5 lg:block lg:max-h-[min(60vh,520px)] lg:overflow-y-auto lg:pr-1" data-lenis-prevent>
          {sections.map((section, index) => {
            const isActive = section.id === activeId;
            return (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  aria-current={isActive ? 'location' : undefined}
                  className={cn(
                    'group flex items-start gap-2 rounded-lg px-2 py-1.5 text-body-sm transition-colors',
                    isActive
                      ? 'bg-brand-primary-soft font-medium text-text-primary'
                      : 'text-text-secondary hover:bg-surface-secondary hover:text-text-primary',
                  )}
                >
                  <span
                    className={cn(
                      'mt-0.5 w-5 shrink-0 text-right text-label-sm tabular-nums',
                      isActive ? 'text-brand-primary' : 'text-text-muted',
                    )}
                  >
                    {String(index + 1).padStart(2, '0')}
                  </span>
                  <span className="min-w-0">{section.title}</span>
                </a>
              </li>
            );
          })}
        </ol>

        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-border-subtle pt-3 text-body-sm text-text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            About {readMinutes} min read
          </span>
          <span className="inline-flex items-center gap-1.5">
            <CalendarDays className="h-3.5 w-3.5" aria-hidden="true" />
            Effective {effective}
          </span>
        </div>
      </nav>
    </aside>
  );
}

function SectionCard({ section, index }) {
  const tone = TONES[index % TONES.length];
  const Icon = section.icon;
  const isCaution = section.pointsTone === 'caution';
  const headingId = `${section.id}-heading`;

  return (
    <Reveal>
      <section
        id={section.id}
        aria-labelledby={headingId}
        className={cn(
          'group relative scroll-mt-28 overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:shadow-card-hover sm:p-6',
          tone.hover,
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-500 group-hover:scale-x-100',
            tone.bar,
          )}
        />

        <div className="flex items-start gap-3">
          <span
            className={cn(
              'flex h-11 w-11 shrink-0 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-105',
              tone.tile,
            )}
          >
            <Icon className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <span className={cn('text-label-sm uppercase tracking-wider', tone.num)}>
              Section {String(index + 1).padStart(2, '0')}
            </span>
            <h2
              id={headingId}
              className="mt-0.5 text-headline-sm text-text-primary sm:text-headline-md"
            >
              {section.title}
            </h2>
          </div>
        </div>

        <div className={cn('mt-4 rounded-xl border px-4 py-3', tone.soft)}>
          <span className={cn('text-label-sm uppercase tracking-wider', tone.num)}>In short</span>
          <p className="mt-1 text-body-md font-medium text-text-primary">{section.summary}</p>
        </div>

        <div className="mt-4 space-y-3">
          {section.body.map((paragraph) => (
            <p key={paragraph} className="text-body-lg leading-relaxed text-text-secondary">
              {paragraph}
            </p>
          ))}
        </div>

        {section.points ? (
          <ul className="mt-4 space-y-1">
            {section.points.map((point) => (
              <li
                key={point}
                className="flex gap-2.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-secondary"
              >
                <span
                  className={cn(
                    'mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full',
                    isCaution ? 'bg-error-bg text-error-text' : tone.tile,
                  )}
                >
                  {isCaution ? (
                    <Ban className="h-3 w-3" aria-hidden="true" />
                  ) : (
                    <Check className="h-3 w-3" strokeWidth={3} aria-hidden="true" />
                  )}
                </span>
                <span className="text-body-lg leading-relaxed text-text-secondary">{point}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </Reveal>
  );
}

export function LegalDocPage({ doc }) {
  const { sections } = doc;
  const readMinutes = Math.max(2, Math.round(countWords(sections) / 200));
  const activeId = useActiveSection(sections);
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 30, restDelta: 0.001 });
  const reduceMotion = useReducedMotion();
  const [showTop, setShowTop] = useState(false);

  useEffect(() => {
    const unsubscribe = scrollYProgress.on('change', (value) => setShowTop(value > 0.18));
    return () => unsubscribe();
  }, [scrollYProgress]);

  const facts = [
    { icon: CalendarDays, label: 'Effective', value: doc.effective },
    { icon: ListChecks, label: 'Sections', value: `${sections.length}` },
    { icon: Clock3, label: 'Read time', value: `~${readMinutes} min` },
    { icon: Sparkles, label: 'Format', value: 'Plain-language summaries' },
  ];

  const HeroIcon = doc.heroIcon;
  const firstSectionId = sections[0]?.id;

  const handleScrollToTop = () => {
    smoothScrollToTop({ smooth: !reduceMotion });
  };

  return (
    <div className="mx-auto max-w-6xl">
      <m.div
        aria-hidden="true"
        style={{ scaleX: progress }}
        className="fixed inset-x-0 top-0 z-[55] h-[3px] origin-left bg-gradient-progress"
      />

      <m.header
        data-motion
        initial="hidden"
        animate="visible"
        variants={heroContainer}
        className="relative isolate overflow-hidden rounded-3xl bg-gradient-deep px-5 py-8 text-text-inverse shadow-brand-ambient sm:px-8 sm:py-10 lg:px-10"
      >
        <span
          aria-hidden="true"
          className={cn('pointer-events-none absolute inset-0', doc.heroOverlay)}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '48px 48px',
          }}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -left-16 h-64 w-64 rounded-full bg-white/10 blur-3xl"
        />
        {HeroIcon ? (
          <HeroIcon
            aria-hidden="true"
            strokeWidth={1}
            className="pointer-events-none absolute -right-8 -top-8 h-48 w-48 rotate-6 text-white/10 sm:h-64 sm:w-64"
          />
        ) : null}

        <div className="relative grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] lg:items-end lg:gap-10">
          <div className="min-w-0">
            <m.div variants={heroItem} className="flex flex-wrap items-center gap-3">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1 text-label-sm uppercase tracking-wider text-white/90">
                <span className="h-1.5 w-1.5 rounded-full bg-white" aria-hidden="true" />
                Legal · {doc.kind}
              </span>
              <Link
                to={doc.crossLink.to}
                className="group inline-flex items-center gap-1 text-label-md text-white/80 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
              >
                {doc.crossLink.label}
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </Link>
            </m.div>

            <m.h1
              variants={heroItem}
              className="mt-4 text-display-lg-mobile tracking-tight text-white sm:text-display-lg"
            >
              {doc.title}
            </m.h1>

            <m.p variants={heroItem} className="mt-3 max-w-2xl text-body-lg leading-relaxed text-white/85">
              {doc.summary}
            </m.p>

            <m.ul variants={heroItem} className="mt-5 flex flex-wrap gap-2">
              {doc.highlights.map((highlight) => {
                const HighlightIcon = highlight.icon;
                return (
                  <li
                    key={highlight.label}
                    className="inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-label-md text-white/90 transition-colors hover:border-white/40 hover:bg-white/15"
                  >
                    <HighlightIcon className="h-3.5 w-3.5" aria-hidden="true" />
                    {highlight.label}
                  </li>
                );
              })}
            </m.ul>

            <m.div variants={heroItem} className="mt-6">
              <a
                href={`#${firstSectionId}`}
                className="inline-flex items-center gap-2 rounded-lg bg-surface-primary px-4 py-2 text-label-lg font-medium text-brand-primary-deep shadow-sm transition hover:-translate-y-0.5 hover:bg-surface-secondary active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 focus-visible:ring-offset-2 focus-visible:ring-offset-brand-primary-deep"
              >
                Start reading
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              </a>
            </m.div>
          </div>

          <m.aside
            variants={heroItem}
            className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-sm"
          >
            <p className="text-label-sm uppercase tracking-wider text-white/70">At a glance</p>
            <dl className="mt-3 space-y-2.5">
              {facts.map((fact) => {
                const FactIcon = fact.icon;
                return (
                  <div key={fact.label} className="flex items-center justify-between gap-3">
                    <dt className="flex items-center gap-2 text-body-sm text-white/75">
                      <FactIcon className="h-4 w-4" aria-hidden="true" />
                      {fact.label}
                    </dt>
                    <dd className="text-right text-label-lg font-medium text-white">{fact.value}</dd>
                  </div>
                );
              })}
            </dl>
          </m.aside>
        </div>
      </m.header>

      <div className="mt-8 grid gap-6 lg:mt-10 lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-10">
        <TableOfContents
          sections={sections}
          activeId={activeId}
          progress={progress}
          readMinutes={readMinutes}
          effective={doc.effective}
        />

        <div className="min-w-0">
          <div className="space-y-5">
            {sections.map((section, index) => (
              <SectionCard key={section.id} section={section} index={index} />
            ))}
          </div>

          <Reveal className="mt-10">
            <h2 className="text-headline-md text-text-primary">{doc.takeaways.title}</h2>
            <p className="mt-1 text-body-md text-text-secondary">{doc.takeaways.body}</p>
          </Reveal>

          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            {doc.takeaways.items.map((item, index) => {
              const ItemIcon = item.icon;
              return (
                <Reveal
                  key={item.title}
                  delay={index * 0.04}
                  className="group flex gap-3 rounded-xl border border-border-subtle bg-surface-primary p-4 shadow-card transition-[transform,box-shadow,border-color] duration-300 hover:-translate-y-0.5 hover:border-brand-primary-border hover:shadow-card-hover"
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-brand-primary-soft text-brand-primary transition-transform duration-300 group-hover:scale-105">
                    <ItemIcon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="text-label-lg font-semibold text-text-primary">{item.title}</p>
                    <p className="mt-0.5 text-body-sm leading-relaxed text-text-secondary">
                      {item.body}
                    </p>
                  </div>
                </Reveal>
              );
            })}
          </div>

          <Reveal className="relative isolate mt-10 overflow-hidden rounded-2xl bg-gradient-deep px-6 py-8 text-text-inverse sm:px-8">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-20 -top-24 h-64 w-64 rounded-full bg-white/10 blur-3xl"
            />
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -bottom-20 left-1/3 h-48 w-48 rounded-full bg-accent-cyan/20 blur-3xl"
            />
            <div className="relative">
              <h2 className="max-w-2xl text-headline-md text-white sm:text-headline-lg">
                {doc.cta.title}
              </h2>
              <p className="mt-2 max-w-2xl text-body-md leading-relaxed text-white/80">
                {doc.cta.body}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                <Link
                  to={doc.cta.primary.to}
                  className="inline-flex items-center gap-2 rounded-lg bg-surface-primary px-4 py-2 text-label-lg font-medium text-brand-primary-deep shadow-sm transition hover:-translate-y-0.5 hover:bg-surface-secondary active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  {doc.cta.primary.label}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
                <Link
                  to={doc.cta.secondary.to}
                  className="inline-flex items-center gap-2 rounded-lg border border-white/30 px-4 py-2 text-label-lg font-medium text-white transition hover:-translate-y-0.5 hover:bg-white/10 active:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70"
                >
                  {doc.cta.secondary.label}
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </div>

      <m.button
        type="button"
        onClick={handleScrollToTop}
        initial={false}
        animate={showTop ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
        transition={reduceMotion ? { duration: 0 } : { duration: DURATION.base }}
        className={cn(
          'fixed bottom-5 right-4 z-40 inline-flex h-11 w-11 items-center justify-center rounded-full bg-brand-primary text-text-inverse shadow-brand-ambient transition-colors hover:bg-brand-primary-dark focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary-light focus-visible:ring-offset-2 sm:bottom-6 sm:right-6',
          !showTop && 'pointer-events-none',
        )}
        tabIndex={showTop ? 0 : -1}
        aria-hidden={!showTop}
        aria-label="Back to top"
      >
        <ArrowUp className="h-5 w-5" aria-hidden="true" />
      </m.button>
    </div>
  );
}