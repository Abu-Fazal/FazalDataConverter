import { m } from 'motion/react';
import { Reveal, Stagger, StaggerItem } from '@/motion/Reveal.jsx';
import { DURATION, EASE } from '@/motion/tokens.js';
import { fadeUp } from '@/motion/variants.js';
import { DEFINITIONS, HOW_IT_WORKS, PRODUCT_SUMMARY } from '@/components/common/landing.js';

export function AnswerSection() {
  return (
    <section aria-labelledby="answers-heading" className="mx-auto max-w-5xl">
      <Reveal className="relative overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-6 shadow-card sm:p-8">
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-1 bg-gradient-brand opacity-70"
        />
        <p className="text-label-sm uppercase tracking-[0.14em] text-brand-primary">
          Product overview
        </p>
        <h2 id="answers-heading" className="mt-2 text-headline-md text-text-primary sm:text-headline-lg">
          What is FazalDataConverter?
        </h2>
        <p className="mt-3 max-w-3xl text-body-md leading-relaxed text-text-secondary">
          {PRODUCT_SUMMARY}
        </p>

        <h3 className="mt-10 text-headline-sm text-text-primary">How it works</h3>
        <Stagger as="ol" className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {HOW_IT_WORKS.map((step, index) => (
            <StaggerItem
              as="li"
              key={step.name}
              variants={fadeUp}
              className="h-full"
            >
              <m.div
                whileHover={{ y: -4 }}
                transition={{ duration: DURATION.base, ease: EASE }}
                className="group h-full rounded-xl border border-border-subtle bg-surface-secondary p-4 transition-[background-color,border-color,box-shadow] duration-300 hover:border-brand-primary-border hover:bg-surface-primary hover:shadow-card"
              >
                <span
                  className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-brand text-label-lg font-semibold text-white shadow-sm transition-transform duration-300 group-hover:scale-110"
                  aria-hidden="true"
                >
                  {index + 1}
                </span>
                <h4 className="mt-3 text-label-lg font-semibold text-text-primary">{step.name}</h4>
                <p className="mt-1 text-body-sm leading-relaxed text-text-secondary">{step.text}</p>
              </m.div>
            </StaggerItem>
          ))}
        </Stagger>

        <h3 className="mt-10 text-headline-sm text-text-primary">Key definitions</h3>
        <dl className="mt-4 grid grid-cols-1 gap-x-8 gap-y-5 md:grid-cols-2">
          {DEFINITIONS.map((item) => (
            <div
              key={item.term}
              className="group border-l-2 border-border-subtle pl-4 transition-[border-color] duration-300 hover:border-brand-primary"
            >
              <dt className="text-label-lg font-semibold text-text-primary">{item.term}</dt>
              <dd className="mt-1 text-body-sm leading-relaxed text-text-secondary">
                {item.definition}
              </dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  );
}