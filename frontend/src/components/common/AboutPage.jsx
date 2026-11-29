import { Fragment, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  animate,
  m,
  useInView,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useScroll,
  useSpring,
  useTransform,
} from 'motion/react';
import {
  ArrowLeftRight,
  ArrowRight,
  BadgeCheck,
  Braces,
  CheckCircle2,
  ChevronDown,
  FileCheck2,
  FileSpreadsheet,
  Gauge,
  History,
  Layers,
  Lock,
  Quote,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Table2,
  Timer,
  UploadCloud,
  Zap,
} from 'lucide-react';
import { Button } from '@/components/ui/button.jsx';
import { Reveal, Stagger, StaggerItem } from '@/motion/Reveal.jsx';
import { DURATION, DISTANCE, EASE } from '@/motion/tokens.js';
import { fadeUp, scaleIn } from '@/motion/variants.js';
import { cn } from '@/components/ui/utils.js';

const specs = [
  {
    icon: ArrowLeftRight,
    title: 'Supported formats',
    body: 'XLSX, XLS, and XLSM to Normal or Workbook JSON, JSON to Excel, plus BSON and static JavaScript data extraction.',
    tone: 'bg-brand-primary-soft text-brand-primary',
    accent: 'bg-gradient-brand',
  },
  {
    icon: BadgeCheck,
    title: 'Verified output',
    body: '100% of officially supported data elements are checked for values, structure, and supported metadata.',
    tone: 'bg-success-bg text-success-text',
    accent: 'bg-gradient-indigo-cyan',
  },
  {
    icon: ShieldCheck,
    title: 'Data Only Mode',
    body: 'Macros, embedded scripts, and dynamic code are never executed. Unsupported input is reported, not guessed.',
    tone: 'bg-brand-secondary-soft text-brand-secondary',
    accent: 'bg-gradient-violet-pink',
  },
  {
    icon: Timer,
    title: 'File limits',
    body: 'Supported files up to 50 MB. Invalid, corrupt, or unsupported files are rejected with a clear validation report.',
    tone: 'bg-info-bg text-info-text',
    accent: 'bg-gradient-indigo-cyan',
  },
];

const trustPoints = [
  'Each account can access only its own uploaded files, converted outputs, and history.',
  'Temporary processing files are deleted automatically after conversion, failure, or cancellation.',
  'Uploaded files are used only for the requested conversion and are never used for advertising.',
  'Deleted files and converted outputs are permanently removed from active storage.',
];

const isolationPoints = [
  'Guest conversions belong to a temporary guest session, not to a permanent profile, and their processing files are cleaned up automatically.',
  'A registered user can read, download, edit, or delete only their own originals, outputs, and history.',
  'Ownership checks run on the server for every read, download, update, and delete request, so a request for another account’s data is denied.',
  'Administrators can review conversion metadata but cannot open original files or converted content.',
  'Deleting a file removes it from active storage; its history metadata remains, but the download option is removed.',
];

const stats = [
  {
    value: 50,
    suffix: ' MB',
    label: 'Per-file ceiling',
    hint: 'Hard limit, enforced before parsing',
    icon: Gauge,
    tone: 'bg-brand-primary-soft text-brand-primary',
    accent: 'bg-gradient-brand',
  },
  {
    value: 100,
    suffix: '%',
    label: 'Elements verified',
    hint: 'Every supported value is checked',
    icon: BadgeCheck,
    tone: 'bg-success-bg text-success-text',
    accent: 'bg-gradient-indigo-cyan',
  },
  {
    value: 0,
    suffix: '',
    label: 'Scripts executed',
    hint: 'Macros never run — Data Only Mode',
    icon: Lock,
    tone: 'bg-brand-secondary-soft text-brand-secondary',
    accent: 'bg-gradient-violet-pink',
  },
  {
    value: 3,
    suffix: ' formats',
    label: 'One pipeline',
    hint: 'Excel, JSON and BSON end to end',
    icon: Layers,
    tone: 'bg-info-bg text-info-text',
    accent: 'bg-gradient-brand',
  },
];

const chapters = [
  {
    id: '01',
    title: 'Exports that look right — but aren’t',
    body: 'A merged header here, a stray date format there. Spreadsheet exports rarely fail loudly; they fail quietly, one dropped column at a time, and the damage shows up downstream hours later.',
    icon: Table2,
    tone: 'bg-warning-bg text-warning-text',
    accent: 'from-warning-dot via-accent-pink to-brand-secondary',
    points: ['Silent nulls and shifted columns', 'Date and number formats that drift', 'Scripts nobody audited'],
  },
  {
    id: '02',
    title: 'Verify before you deliver',
    body: 'The converter inspects the file first, then converts, then checks the output element by element. If something is unsupported, it is reported with a readable reason instead of being guessed or skipped.',
    icon: Search,
    tone: 'bg-processing-bg text-processing-text',
    accent: 'from-processing-dot via-brand-primary to-accent-cyan',
    points: ['Structure, values and metadata checked', 'Unsupported input is reported, not guessed', 'Every run ends with a verification result'],
  },
  {
    id: '03',
    title: 'Your data stays yours',
    body: 'Every original and every converted file belongs to the session or account that created it. Ownership is enforced on the server for every request, and temporary processing files are removed after the run.',
    icon: Lock,
    tone: 'bg-success-bg text-success-text',
    accent: 'from-success-dot via-accent-cyan to-brand-primary',
    points: ['Ownership checks on every request', 'Temporary files cleaned up automatically', 'No reuse of your data, ever'],
  },
];

const principles = [
  'Verify, don’t guess',
  'No hidden execution',
  'Ownership by default',
  'Clear errors, always',
];

const founderDuties = [
  {
    icon: SlidersHorizontal,
    title: 'Designs the conversion engines',
    body: 'Excel, JSON and BSON pipelines that stay predictable across messy real-world files.',
  },
  {
    icon: BadgeCheck,
    title: 'Writes the validation rules',
    body: 'Every officially supported element is compared before anything is delivered.',
  },
  {
    icon: ShieldCheck,
    title: 'Guards the privacy model',
    body: 'Server-side ownership checks, no macros, and temporary files that do not linger.',
  },
  {
    icon: Sparkles,
    title: 'Keeps the product honest',
    body: 'No guessing, no silent fixes, and no features that would quietly touch your data.',
  },
];

const pipeline = [
  {
    step: '01',
    icon: UploadCloud,
    title: 'Upload & inspect',
    body: 'The file is read once, validated, and its sheets, rows and sizes are counted before anything runs.',
    tone: 'bg-brand-primary-soft text-brand-primary',
  },
  {
    step: '02',
    icon: SlidersHorizontal,
    title: 'Normalise',
    body: 'Headers, types and dates are mapped into a predictable structure you choose — normal or workbook JSON.',
    tone: 'bg-brand-secondary-soft text-brand-secondary',
  },
  {
    step: '03',
    icon: Zap,
    title: 'Convert',
    body: 'Excel to JSON or Excel, JSON to Excel, plus BSON and static JavaScript data extraction.',
    tone: 'bg-info-bg text-info-text',
  },
  {
    step: '04',
    icon: FileCheck2,
    title: 'Verify & deliver',
    body: 'Output is checked element by element. Failures arrive with a report that explains how to retry.',
    tone: 'bg-success-bg text-success-text',
  },
];

const heroContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.08, delayChildren: 0.1 } },
};

const heroItem = {
  hidden: { opacity: 0, y: DISTANCE.lg },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

const wordContainer = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.05, delayChildren: 0.15 } },
};

const wordItem = {
  hidden: { opacity: 0, y: '110%' },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

const HERO_LINE = 'Data conversion should never be a leap of faith.';

function CountUp({ to, suffix = '', duration = 1.1 }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, amount: 0.6 });
  const reduceMotion = useReducedMotion();
  // Start at the final value so prerendered HTML carries the real figure.
  const [value, setValue] = useState(to);

  useEffect(() => {
    if (!inView) return undefined;
    if (reduceMotion) {
      setValue(to);
      return undefined;
    }
    const controls = animate(0, to, {
      duration,
      ease: EASE,
      onUpdate: (latest) => setValue(latest),
    });
    return () => controls.stop();
  }, [inView, to, duration, reduceMotion]);

  return (
    <span ref={ref} className="tabular-nums">
      {Math.round(value)}
      {suffix}
    </span>
  );
}

function FloatingChip({ icon: Icon, label, className, delay = 0 }) {
  return (
    <m.div
      aria-hidden="true"
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1, y: [0, -8, 0] }}
      transition={{
        opacity: { duration: DURATION.base, delay },
        scale: { duration: DURATION.base, delay },
        y: { duration: 6, repeat: Infinity, ease: 'easeInOut', delay },
      }}
      className={cn(
        'pointer-events-none absolute z-10 inline-flex items-center gap-1.5 rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-label-sm text-white shadow-brand-ambient backdrop-blur',
        className,
      )}
    >
      <Icon className="h-3.5 w-3.5" />
      {label}
    </m.div>
  );
}

function AboutHero() {
  const heroRef = useRef(null);
  const { scrollYProgress } = useScroll({ target: heroRef, offset: ['start start', 'end start'] });
  const blobLeft = useTransform(scrollYProgress, [0, 1], [0, 130]);
  const blobRight = useTransform(scrollYProgress, [0, 1], [0, -110]);
  const visualLift = useTransform(scrollYProgress, [0, 1], [0, 70]);

  const words = HERO_LINE.split(' ');

  return (
    <section
      ref={heroRef}
      aria-labelledby="about-heading"
      className="relative isolate overflow-hidden rounded-3xl bg-gradient-deep px-5 pb-16 pt-14 text-text-inverse sm:px-10 sm:pt-16 lg:px-14 lg:pb-24 lg:pt-20"
    >
      <m.div
        aria-hidden="true"
        style={{ y: blobLeft }}
        className="pointer-events-none absolute -left-24 -top-28 h-80 w-80 rounded-full bg-brand-primary/50 blur-3xl"
      />
      <m.div
        aria-hidden="true"
        style={{ y: blobRight }}
        className="pointer-events-none absolute -right-16 top-1/4 h-72 w-72 rounded-full bg-accent-pink/30 blur-3xl"
      />
      <m.div
        aria-hidden="true"
        style={{ y: blobRight }}
        className="pointer-events-none absolute -bottom-24 left-1/3 h-72 w-72 rounded-full bg-accent-cyan/20 blur-3xl"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.14]"
        style={{
          backgroundImage:
            'linear-gradient(rgba(255,255,255,0.4) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.4) 1px, transparent 1px)',
          backgroundSize: '56px 56px',
        }}
      />

      <m.div
        data-motion
        initial="hidden"
        animate="visible"
        variants={heroContainer}
        className="relative grid items-center gap-12 lg:grid-cols-[1.1fr_0.9fr]"
      >
        <div className="min-w-0">
          <m.div
            variants={heroItem}
            className="inline-flex flex-wrap items-center gap-2 rounded-full border border-white/25 bg-white/10 px-3.5 py-1.5 text-label-sm uppercase tracking-wider text-white/90 backdrop-blur"
          >
            <span className="relative flex h-1.5 w-1.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-accent-cyan opacity-75" />
              <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-accent-cyan" />
            </span>
            The story behind FazalDataConverter
          </m.div>

          <m.h1
            id="about-heading"
            variants={wordContainer}
            className="mt-5 text-display-lg-mobile tracking-tight md:text-display-lg"
          >
            {words.map((word, index) => (
              <Fragment key={`${word}-${index}`}>
                <span className="inline-block overflow-hidden pb-1 align-bottom">
                  <m.span variants={wordItem} className="inline-block">
                    {word === 'faith.' ? (
                      <span className="bg-gradient-to-r from-accent-cyan-light via-brand-primary-light to-accent-pink-light bg-clip-text text-transparent">
                        {word}
                      </span>
                    ) : (
                      word
                    )}
                  </m.span>
                </span>{' '}
              </Fragment>
            ))}
          </m.h1>

          <m.p variants={heroItem} className="mt-5 max-w-2xl text-body-md leading-relaxed text-white/80 sm:text-body-lg">
            FazalDataConverter is a browser-first workspace for Excel, JSON and BSON conversion.
            It exists for one reason: a converted file should be correct, verifiable and private —
            every single time.
          </m.p>

          <m.div variants={heroItem} className="mt-7 flex flex-wrap items-center gap-3">
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
              <Button
                asChild
                size="large"
                className="bg-surface-primary text-brand-primary-deep shadow-brand-ambient transition-[background-color,box-shadow] duration-200 hover:bg-brand-primary-soft hover:shadow-violet-ambient"
              >
                <Link to="/converter">
                  Start a conversion
                  <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                </Link>
              </Button>
            </m.div>
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
              <Button
                asChild
                size="large"
                variant="ghost"
                className="border border-white/30 text-white transition-[background-color,border-color] duration-200 hover:border-white/60 hover:bg-white/10 hover:text-white"
              >
                <a href="#founder">Meet the founder</a>
              </Button>
            </m.div>
          </m.div>

          <m.ul variants={heroItem} className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-label-md text-white/75">
            {[
              { icon: Lock, label: 'No macros executed' },
              { icon: Gauge, label: '50 MB per file' },
              { icon: ShieldCheck, label: 'Ownership checked' },
            ].map((item) => (
              <li key={item.label} className="inline-flex items-center gap-1.5">
                <item.icon className="h-3.5 w-3.5 text-accent-cyan-light" aria-hidden="true" />
                {item.label}
              </li>
            ))}
          </m.ul>
        </div>

        <m.div variants={heroItem} style={{ y: visualLift }} className="relative mx-auto w-full max-w-sm lg:max-w-none">
          <FloatingChip icon={BadgeCheck} label="Schema verified" className="-left-2 top-6 sm:-left-6" delay={0.6} />
          <FloatingChip icon={Lock} label="Private to you" className="-right-1 bottom-8 sm:-right-4" delay={0.9} />

          <div className="relative overflow-hidden rounded-2xl border border-white/20 bg-white/10 p-5 shadow-[0_24px_64px_rgba(15,10,60,0.45)] backdrop-blur-md">
            <div className="flex items-center justify-between">
              <span className="text-label-sm uppercase tracking-wider text-white/60">conversion preview</span>
              <div className="flex gap-1.5" aria-hidden="true">
                <span className="h-2 w-2 rounded-full bg-accent-pink/80" />
                <span className="h-2 w-2 rounded-full bg-warning-dot/80" />
                <span className="h-2 w-2 rounded-full bg-success-dot/80" />
              </div>
            </div>

            <div className="mt-5 flex items-center justify-between gap-2">
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-3 py-4">
                <FileSpreadsheet className="h-6 w-6 text-success-dot" aria-hidden="true" />
                <span className="text-label-md text-white/85">book.xlsx</span>
              </div>
              <m.div
                aria-hidden="true"
                animate={{ x: [0, 6, 0] }}
                transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/15 text-white"
              >
                <ArrowRight className="h-4 w-4" />
              </m.div>
              <div className="flex min-w-0 flex-1 flex-col items-center gap-2 rounded-xl border border-accent-cyan/40 bg-accent-cyan/10 px-3 py-4">
                <Braces className="h-6 w-6 text-accent-cyan-light" aria-hidden="true" />
                <span className="text-label-md text-white/85">book.json</span>
              </div>
            </div>

            <ul className="mt-5 space-y-2">
              {['Values compared', 'Structure checked', 'Metadata verified'].map((row, index) => (
                <m.li
                  key={row}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ duration: DURATION.base, ease: EASE, delay: 1 + index * 0.18 }}
                  className="flex items-center gap-2 rounded-lg bg-white/5 px-3 py-2 text-label-md text-white/80"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-dot" aria-hidden="true" />
                  {row}
                </m.li>
              ))}
            </ul>
          </div>
        </m.div>
      </m.div>

      <m.a
        href="#story"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 1.4, duration: DURATION.base }}
        className="relative mt-12 flex items-center justify-center gap-2 text-label-sm uppercase tracking-wider text-white/60 transition-colors hover:text-white"
      >
        Scroll to read the story
        <m.span animate={{ y: [0, 4, 0] }} transition={{ duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}>
          <ChevronDown className="h-4 w-4" aria-hidden="true" />
        </m.span>
      </m.a>
    </section>
  );
}

function StatBand() {
  return (
    <Stagger as="section" aria-label="Product facts" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <StaggerItem
            key={stat.label}
            variants={scaleIn}
            whileHover={{ y: -6 }}
            className="group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-4 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:shadow-card-hover sm:p-5"
          >
            <span
              aria-hidden="true"
              className={cn(
                'absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100',
                stat.accent,
              )}
            />
            <span
              aria-hidden="true"
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110',
                stat.tone,
              )}
            >
              <Icon className="h-4 w-4" />
            </span>
            <p className="mt-3 text-headline-md font-bold text-text-primary">
              <CountUp to={stat.value} suffix={stat.suffix} />
            </p>
            <p className="mt-0.5 text-label-md text-text-secondary">{stat.label}</p>
            <p className="mt-1 hidden text-label-sm font-normal text-text-muted sm:block">{stat.hint}</p>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}

function StorySection() {
  const trackRef = useRef(null);
  const { scrollYProgress } = useScroll({ target: trackRef, offset: ['start 75%', 'end 55%'] });
  const lineScale = useSpring(scrollYProgress, { stiffness: 90, damping: 24, restDelta: 0.001 });

  return (
    <section id="story" aria-labelledby="story-heading" className="scroll-mt-24">
      <Reveal className="max-w-2xl">
        <p className="inline-flex items-center gap-2 rounded-full border border-brand-primary-border bg-brand-primary-soft px-3 py-1 text-label-sm uppercase tracking-wider text-brand-primary">
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Why this exists
        </p>
        <h2 id="story-heading" className="mt-3 text-headline-lg font-bold tracking-tight text-text-primary sm:text-display-lg-mobile">
          Three promises, built into the pipeline
        </h2>
        <p className="mt-2 text-body-md leading-relaxed text-text-secondary">
          Most conversion tools ask you to trust the download button. This one was built the other
          way around — start from the failure modes and design them out.
        </p>
      </Reveal>

      <div ref={trackRef} className="relative mt-10 pl-14 sm:pl-20">
        <div aria-hidden="true" className="absolute bottom-2 left-[22px] top-2 w-px bg-border-subtle" />
        <m.div
          aria-hidden="true"
          style={{ scaleY: lineScale }}
          className="absolute bottom-2 left-[22px] top-2 w-px origin-top bg-gradient-brand"
        />

        <div className="space-y-6 sm:space-y-8">
          {chapters.map((chapter, index) => {
            const Icon = chapter.icon;
            return (
              <Reveal key={chapter.id} delay={index * 0.05} className="relative">
                <span
                  aria-hidden="true"
                  className={cn(
                    'absolute -left-14 top-4 flex h-11 w-11 items-center justify-center rounded-2xl border border-border-subtle bg-surface-primary shadow-card sm:-left-20',
                    chapter.tone,
                  )}
                >
                  <Icon className="h-5 w-5" />
                </span>
                <m.div
                  whileHover={{ y: -6 }}
                  transition={{ duration: DURATION.base, ease: EASE }}
                  className="group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:shadow-card-hover sm:p-6"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute -right-4 -top-6 select-none text-[80px] font-black leading-none text-brand-primary/5 transition-colors duration-300 group-hover:text-brand-primary/10',
                    )}
                  >
                    {chapter.id}
                  </span>
                  <span
                    aria-hidden="true"
                    className={cn(
                      'absolute inset-y-0 left-0 w-1 origin-top scale-y-0 bg-gradient-to-b transition-transform duration-500 group-hover:scale-y-100',
                      chapter.accent,
                    )}
                  />
                  <div className="relative">
                    <p className="text-label-sm uppercase tracking-wider text-text-muted">Chapter {chapter.id}</p>
                    <h3 className="mt-1 text-headline-sm text-text-primary">{chapter.title}</h3>
                    <p className="mt-2 text-body-md leading-relaxed text-text-secondary">{chapter.body}</p>
                    <ul className="mt-4 flex flex-wrap gap-2">
                      {chapter.points.map((point) => (
                        <li
                          key={point}
                          className="inline-flex items-center gap-1.5 rounded-full border border-border-subtle bg-surface-secondary px-2.5 py-1 text-label-sm text-text-secondary transition-colors duration-200 group-hover:border-brand-primary-border group-hover:text-brand-primary-deep"
                        >
                          <CheckCircle2 className="h-3 w-3 text-success-text" aria-hidden="true" />
                          {point}
                        </li>
                      ))}
                    </ul>
                  </div>
                </m.div>
              </Reveal>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function FounderSection() {
  const cardRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const pointerX = useMotionValue(50);
  const pointerY = useMotionValue(50);
  const rawRotateX = useMotionValue(0);
  const rawRotateY = useMotionValue(0);
  const rotateX = useSpring(rawRotateX, { stiffness: 140, damping: 18 });
  const rotateY = useSpring(rawRotateY, { stiffness: 140, damping: 18 });
  const spotlight = useMotionTemplate`radial-gradient(460px circle at ${pointerX}% ${pointerY}%, rgba(81,69,229,0.16), transparent 62%)`;

  function handlePointerMove(event) {
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = (event.clientX - rect.left) / rect.width;
    const py = (event.clientY - rect.top) / rect.height;
    pointerX.set(px * 100);
    pointerY.set(py * 100);
    if (reduceMotion) return;
    rawRotateX.set((0.5 - py) * 7);
    rawRotateY.set((px - 0.5) * 9);
  }

  function handlePointerLeave() {
    pointerX.set(50);
    pointerY.set(50);
    rawRotateX.set(0);
    rawRotateY.set(0);
  }

  return (
    <section
      id="founder"
      aria-labelledby="founder-heading"
      className="relative isolate scroll-mt-24 overflow-hidden rounded-3xl border border-border-subtle bg-gradient-lavender p-5 sm:p-8 lg:p-10"
    >
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-24 h-72 w-72 rounded-full bg-accent-pink/15 blur-3xl"
      />
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -bottom-28 -left-20 h-72 w-72 rounded-full bg-brand-primary/15 blur-3xl"
      />

      <Reveal className="relative">
        <p className="inline-flex items-center gap-2 rounded-full border border-brand-primary-border bg-surface-primary/80 px-3 py-1 text-label-sm uppercase tracking-wider text-brand-primary">
          <Quote className="h-3.5 w-3.5" aria-hidden="true" />
          The founder
        </p>
        <h2 id="founder-heading" className="sr-only">
          About the founder
        </h2>
      </Reveal>

      <div className="relative mt-6 grid gap-8 lg:grid-cols-[0.85fr_1.15fr] lg:items-center">
        <Reveal className="flex flex-col items-center text-center lg:items-start lg:text-left">
          <div className="relative flex h-44 w-44 items-center justify-center">
            <m.span
              aria-hidden="true"
              animate={{ rotate: 360 }}
              transition={{ duration: 18, repeat: Infinity, ease: 'linear' }}
              className="absolute inset-0 rounded-full opacity-90 blur-[1px]"
              style={{
                backgroundImage:
                  'conic-gradient(from 0deg, #4F46E5, #7C3AED, #EC4899, #06B6D4, #4F46E5)',
              }}
            />
            <span aria-hidden="true" className="absolute inset-[7px] rounded-full bg-surface-primary" />
            <m.span
              aria-hidden="true"
              animate={{ scale: [1, 1.05, 1] }}
              transition={{ duration: 5, repeat: Infinity, ease: 'easeInOut' }}
              className="absolute inset-[16px] rounded-full bg-gradient-lavender"
            />
            <span className="relative text-display-lg font-black tracking-tight text-brand-primary-deep">
              AF
            </span>
          </div>

          <h3 className="mt-5 text-headline-md font-bold text-text-primary">Abu Fazal</h3>
          <p className="mt-1 text-body-sm font-medium text-brand-secondary">Founder &amp; Lead Engineer</p>
          <p className="mt-2 max-w-xs text-body-sm leading-relaxed text-text-secondary">
            Builder of the conversion engines, the validation rules and the privacy model behind
            FazalDataConverter.
          </p>

          <ul className="mt-4 flex flex-wrap justify-center gap-2 lg:justify-start">
            {principles.map((principle, index) => (
              <m.li
                key={principle}
                whileHover={{ y: -2, scale: 1.03 }}
                className={cn(
                  'rounded-full border px-2.5 py-1 text-label-sm',
                  index % 2 === 0
                    ? 'border-brand-primary-border bg-brand-primary-soft text-brand-primary-deep'
                    : 'border-accent-pink-border bg-accent-pink-soft text-accent-pink-dark',
                )}
              >
                {principle}
              </m.li>
            ))}
          </ul>
        </Reveal>

        <Reveal delay={0.1}>
          <div style={{ perspective: 1200 }}>
            <m.div
              ref={cardRef}
              onPointerMove={handlePointerMove}
              onPointerLeave={handlePointerLeave}
              style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
              className="group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card sm:p-7"
            >
              <m.span aria-hidden="true" style={{ backgroundImage: spotlight }} className="pointer-events-none absolute inset-0" />

              <div className="relative">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <span className="inline-flex items-center gap-2 rounded-full bg-brand-primary-soft px-3 py-1 text-label-sm font-semibold text-brand-primary-deep">
                    <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    Why I built it
                  </span>
                  <m.span
                    aria-hidden="true"
                    className="text-brand-secondary/30 transition-colors duration-300 group-hover:text-brand-secondary/60"
                  >
                    <Quote className="h-7 w-7" />
                  </m.span>
                </div>

                <blockquote className="mt-4 text-headline-sm leading-relaxed text-text-primary">
                  “A conversion is only finished when you can trust every value that comes out of it.”
                </blockquote>

                <p className="mt-3 text-body-md leading-relaxed text-text-secondary">
                  FazalDataConverter started with a simple frustration: exporting a workbook to JSON
                  looked fine until a downstream service failed on a date format, a merged header, or
                  a column that had quietly gone missing. Instead of writing another one-off script, I
                  built a converter that inspects first, converts second, and proves the output before
                  you download it.
                </p>

                <ul className="mt-5 grid gap-2.5 sm:grid-cols-2">
                  {founderDuties.map((duty) => {
                    const Icon = duty.icon;
                    return (
                      <m.li
                        key={duty.title}
                        whileHover={{ x: 4 }}
                        className="group/duty flex items-start gap-2.5 rounded-xl border border-border-subtle bg-surface-secondary/70 p-3 transition-colors duration-200 hover:border-brand-primary-border hover:bg-brand-primary-soft"
                      >
                        <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-surface-primary text-brand-primary shadow-card transition-transform duration-300 group-hover/duty:rotate-6">
                          <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                        </span>
                        <span className="min-w-0">
                          <span className="block text-label-lg font-semibold text-text-primary">{duty.title}</span>
                          <span className="mt-0.5 block text-label-sm font-normal leading-5 text-text-muted">
                            {duty.body}
                          </span>
                        </span>
                      </m.li>
                    );
                  })}
                </ul>

                <div className="mt-5 flex flex-wrap gap-2">
                  <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                    <Button asChild className="bg-gradient-brand text-text-inverse hover:bg-gradient-brand-hover">
                      <Link to="/converter">
                        Try the converter
                        <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
                      </Link>
                    </Button>
                  </m.div>
                  <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
                    <Button asChild variant="outline">
                      <a href="#trust">Read the privacy promise</a>
                    </Button>
                  </m.div>
                </div>
              </div>
            </m.div>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

function PipelineSection() {
  return (
    <section aria-labelledby="pipeline-heading">
      <Reveal className="max-w-2xl">
        <p className="inline-flex items-center gap-2 rounded-full border border-accent-cyan-border bg-accent-cyan-soft px-3 py-1 text-label-sm uppercase tracking-wider text-accent-cyan-dark">
          <Layers className="h-3.5 w-3.5" aria-hidden="true" />
          Inside the engine
        </p>
        <h2 id="pipeline-heading" className="mt-3 text-headline-lg font-bold tracking-tight text-text-primary sm:text-display-lg-mobile">
          What happens after you press convert
        </h2>
      </Reveal>

      <Stagger className="relative mt-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <div
          aria-hidden="true"
          className="absolute left-0 right-0 top-1/2 hidden h-px bg-gradient-to-r from-transparent via-brand-primary-border to-transparent xl:block"
        />
        {pipeline.map((stage) => {
          const Icon = stage.icon;
          return (
            <StaggerItem
              key={stage.step}
              variants={fadeUp}
              whileHover={{ y: -8 }}
              className="group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:shadow-card-hover"
            >
              <span
                aria-hidden="true"
                className="absolute right-3 top-3 text-headline-md font-black text-brand-primary/5 transition-colors duration-300 group-hover:text-brand-primary/10"
              >
                {stage.step}
              </span>
              <span
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110',
                  stage.tone,
                )}
                aria-hidden="true"
              >
                <Icon className="h-5 w-5" />
              </span>
              <h3 className="mt-3 text-label-lg font-semibold text-text-primary">{stage.title}</h3>
              <p className="mt-1 text-body-sm leading-relaxed text-text-secondary">{stage.body}</p>
            </StaggerItem>
          );
        })}
      </Stagger>
    </section>
  );
}

function SpecsSection() {
  return (
    <section aria-label="Product specifications">
      <Reveal className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-label-sm uppercase tracking-wider text-text-muted">Product specifications</p>
          <h2 className="mt-1 text-headline-md font-bold text-text-primary sm:text-headline-lg">
            The limits, stated plainly
          </h2>
        </div>
        <p className="max-w-sm text-body-sm text-text-secondary">
          These are hard constraints, not marketing claims — the same rules apply on every file.
        </p>
      </Reveal>

      <Stagger className="mt-5 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {specs.map((spec) => {
          const Icon = spec.icon;
          return (
            <StaggerItem
              key={spec.title}
              variants={fadeUp}
              whileHover={{ y: -6 }}
              className="group relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-5 shadow-card transition-[border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:shadow-card-hover"
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100',
                  spec.accent,
                )}
              />
              <span
                className={cn(
                  'flex h-10 w-10 items-center justify-center rounded-xl transition-transform duration-300 group-hover:scale-110',
                  spec.tone,
                )}
                aria-hidden="true"
              >
                <Icon size={20} />
              </span>
              <h3 className="mt-3 text-headline-sm text-text-primary">{spec.title}</h3>
              <p className="mt-1.5 text-body-sm leading-relaxed text-text-secondary">{spec.body}</p>
            </StaggerItem>
          );
        })}
      </Stagger>
    </section>
  );
}

export function AboutPage() {
  return (
    <div className="space-y-16 sm:space-y-20 lg:space-y-24">
      <AboutHero />
      <StatBand />
      <StorySection />
      <FounderSection />
      <PipelineSection />
      <SpecsSection />

      <section
        id="support"
        aria-labelledby="support-heading"
        className="relative scroll-mt-24 overflow-hidden rounded-2xl border border-border-subtle bg-gradient-ice p-5 sm:p-7"
      >
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-accent-cyan/15 blur-3xl"
        />
        <Reveal className="relative flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full border border-accent-cyan-border bg-surface-primary/80 px-3 py-1 text-label-sm uppercase tracking-wider text-accent-cyan-dark">
              <FileCheck2 className="h-3.5 w-3.5" aria-hidden="true" />
              Support &amp; docs
            </span>
            <h2 id="support-heading" className="mt-3 text-headline-md text-text-primary">
              Start converting, or review what you already ran
            </h2>
            <p className="mt-2 text-body-md leading-relaxed text-text-secondary">
              Validation and conversion errors always explain what failed and how to retry. History
              keeps every original and converted file attached to your account until you delete it.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
              <Button asChild>
                <Link to="/converter">
                  <FileCheck2 className="mr-2 h-4 w-4" aria-hidden="true" />
                  Open Converter
                </Link>
              </Button>
            </m.div>
            <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
              <Button asChild variant="outline">
                <Link to="/history">
                  <History className="mr-2 h-4 w-4" aria-hidden="true" />
                  View History
                </Link>
              </Button>
            </m.div>
          </div>
        </Reveal>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section
          id="trust"
          aria-labelledby="trust-heading"
          className="relative scroll-mt-24 overflow-hidden rounded-2xl border border-success-border bg-success-bg/60 p-5 sm:p-7"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-14 -top-16 h-48 w-48 rounded-full bg-success-dot/15 blur-3xl"
          />
          <Reveal className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-success-border bg-surface-primary/80 px-3 py-1 text-label-sm uppercase tracking-wider text-success-text">
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              Privacy &amp; security
            </span>
            <h2 id="trust-heading" className="mt-3 text-headline-md text-text-primary">
              Privacy, security &amp; trust
            </h2>
            <ul className="mt-4 space-y-3">
              {trustPoints.map((point) => (
                <m.li
                  key={point}
                  whileHover={{ x: 3 }}
                  className="flex items-start gap-2.5 rounded-xl bg-surface-primary/70 p-3 text-body-sm text-text-secondary transition-colors duration-200 hover:bg-surface-primary"
                >
                  <ShieldCheck size={18} className="mt-0.5 shrink-0 text-success-text" aria-hidden="true" />
                  <span>{point}</span>
                </m.li>
              ))}
            </ul>
          </Reveal>
        </section>

        <section
          id="data-isolation"
          aria-labelledby="data-isolation-heading"
          className="relative scroll-mt-24 overflow-hidden rounded-2xl border border-brand-primary-border bg-brand-primary-soft/60 p-5 sm:p-7"
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -right-14 -bottom-16 h-48 w-48 rounded-full bg-brand-primary/15 blur-3xl"
          />
          <Reveal className="relative">
            <span className="inline-flex items-center gap-2 rounded-full border border-brand-primary-border bg-surface-primary/80 px-3 py-1 text-label-sm uppercase tracking-wider text-brand-primary">
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              Data isolation
            </span>
            <h2 id="data-isolation-heading" className="mt-3 text-headline-md text-text-primary">
              Data isolation
            </h2>
            <p className="mt-2 text-body-md leading-relaxed text-text-secondary">
              Every uploaded file, converted output, and history record is attached to the session or
              account that created it. Access is enforced on the server for every request, so data never
              crosses between users.
            </p>
            <ul className="mt-4 space-y-3">
              {isolationPoints.map((point) => (
                <m.li
                  key={point}
                  whileHover={{ x: 3 }}
                  className="flex items-start gap-2.5 rounded-xl bg-surface-primary/70 p-3 text-body-sm text-text-secondary transition-colors duration-200 hover:bg-surface-primary"
                >
                  <ShieldCheck size={18} className="mt-0.5 shrink-0 text-brand-primary" aria-hidden="true" />
                  <span>{point}</span>
                </m.li>
              ))}
            </ul>
          </Reveal>
        </section>
      </div>

      <Reveal className="relative isolate overflow-hidden rounded-3xl bg-gradient-brand px-5 py-12 text-center text-text-inverse sm:px-10 sm:py-14">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -left-20 -top-24 h-64 w-64 rounded-full bg-white/10 blur-3xl"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -bottom-24 -right-16 h-64 w-64 rounded-full bg-accent-cyan/20 blur-3xl"
        />
        <h2 className="relative text-headline-md font-bold sm:text-headline-lg">
          Ready to convert with confidence?
        </h2>
        <p className="relative mx-auto mt-2 max-w-xl text-body-md text-white/85">
          Upload a workbook and see the verified output — inspected, converted, and checked before
          you download it.
        </p>
        <div className="relative mt-6 flex flex-wrap justify-center gap-2.5">
          <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
            <Button asChild size="large" className="bg-surface-primary text-brand-primary-deep hover:bg-brand-primary-soft">
              <Link to="/converter">
                Start converting
                <ArrowRight className="ml-2 h-4 w-4" aria-hidden="true" />
              </Link>
            </Button>
          </m.div>
          <m.div whileHover={{ y: -2 }} whileTap={{ scale: 0.97 }}>
            <Button
              asChild
              size="large"
              variant="ghost"
              className="border border-white/40 text-white hover:bg-white/10 hover:text-white"
            >
              <a href="#trust">Read the trust model</a>
            </Button>
          </m.div>
        </div>
      </Reveal>
    </div>
  );
}