import { Link } from 'react-router-dom';
import { m } from 'motion/react';
import { ArrowLeftRight, Lock } from 'lucide-react';
import { DURATION, EASE, VIEWPORT } from '@/motion/tokens.js';
import { staggerContainer } from '@/motion/variants.js';

const columns = [
  {
    title: 'Product',
    links: [
      { label: 'Converter', to: '/converter' },
      { label: 'Excel to JSON', to: '/converter' },
      { label: 'JSON to Excel', to: '/converter' },
      { label: 'BSON Support', to: '/converter' },
      { label: 'Format Validation', to: '/converter' },
    ],
  },
  {
    title: 'Navigation',
    links: [
      { label: 'Home', to: '/' },
      { label: 'Converter', to: '/converter' },
      { label: 'History', to: '/history' },
      { label: 'About', to: '/about' },
    ],
  },
  {
    title: 'Legal & Trust',
    links: [
      { label: 'Privacy Policy', to: '/privacy' },
      { label: 'Terms & Conditions', to: '/terms' },
      { label: 'Security Architecture', to: '/about#trust' },
      { label: 'Data Isolation', to: '/about#data-isolation' },
    ],
  },
];

const maskUp = {
  hidden: { y: '115%' },
  visible: { y: 0, transition: { duration: DURATION.slow, ease: EASE } },
};

const fadeUp = {
  hidden: { opacity: 0, y: 10 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE } },
};

const fadeItem = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE } },
};

export function Footer() {
  return (
    <footer className="mt-auto w-full bg-surface-primary pt-14 pb-8" aria-label="Site footer">
      <div className="mx-auto flex max-w-7xl flex-col gap-12 px-4 sm:px-6 lg:px-8 2xl:max-w-[1400px] min-[1920px]:max-w-[1560px] min-[2560px]:max-w-[1720px]">
        <div className="grid grid-cols-12 gap-x-4 gap-y-8 sm:gap-x-6 sm:gap-y-10 lg:gap-x-10">
          <m.div
            data-motion
            className="col-span-12 flex flex-col gap-4 lg:col-span-6 lg:pr-6"
            initial="hidden"
            whileInView="visible"
            viewport={VIEWPORT}
            variants={staggerContainer(0.06)}
          >
            <Link
              to="/"
              className="flex items-center gap-3 self-start rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
            >
              <m.span
                variants={fadeItem}
                className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-brand text-text-inverse shadow-sm"
                aria-hidden="true"
              >
                <ArrowLeftRight size={18} />
              </m.span>
              <span className="overflow-hidden">
                <m.span
                  variants={maskUp}
                  className="block text-headline-sm tracking-tight text-text-primary"
                >
                  FazalDataConverter
                </m.span>
              </span>
            </Link>
            <m.p
              variants={fadeUp}
              className="text-body-md leading-relaxed text-text-secondary"
            >
              High-performance Excel, JSON, and BSON data conversion engine with browser-first
              processing, verified type fidelity, and secure cloud storage.
            </m.p>
            <m.div
              variants={fadeUp}
              className="flex items-center gap-1.5 text-label-sm text-text-muted"
            >
              <Lock size={16} className="text-brand-primary" aria-hidden="true" />
              Zero-retention browser runtime memory isolation
            </m.div>
          </m.div>

          {columns.map((column) => (
            <m.div
              key={column.title}
              data-motion
              className="col-span-6 flex flex-col gap-4 sm:col-span-4 lg:col-span-2"
              initial="hidden"
              whileInView="visible"
              viewport={VIEWPORT}
              variants={staggerContainer(0.05)}
            >
              <h3 className="overflow-hidden text-label-sm font-semibold uppercase tracking-wider text-text-primary">
                <m.span variants={maskUp} className="block">
                  {column.title}
                </m.span>
              </h3>
              <ul className="flex flex-col gap-2.5 text-body-sm text-text-secondary">
                {column.links.map((link) => (
                  <m.li key={link.label} variants={fadeItem}>
                    <Link
                      to={link.to}
                      className="group -my-1 flex min-h-[24px] items-center gap-1.5 py-1 transition-colors duration-200 hover:text-brand-primary"
                    >
                      <span className="transition-transform duration-200 group-hover:translate-x-0.5">
                        {link.label}
                      </span>
                    </Link>
                  </m.li>
                ))}
              </ul>
            </m.div>
          ))}
        </div>

        <m.div
          data-motion
          className="flex justify-center rounded-xl bg-surface-secondary/60 px-6 py-4"
          initial="hidden"
          whileInView="visible"
          viewport={{ once: true, amount: 0.6 }}
          variants={staggerContainer(0.05)}
        >
          <p className="overflow-hidden text-center text-label-md text-text-muted">
            <m.span variants={maskUp} className="block">
              &copy; {new Date().getFullYear()} FazalDataConverter. All rights reserved.
            </m.span>
          </p>
        </m.div>
      </div>
    </footer>
  );
}