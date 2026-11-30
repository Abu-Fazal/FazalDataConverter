import { useState } from 'react';
import { Plus } from 'lucide-react';
import { cn } from '@/components/ui/utils.js';
import { Reveal, Stagger, StaggerItem } from '@/motion/Reveal.jsx';
import { fadeUp } from '@/motion/variants.js';
import { HOME_FAQS } from '@/components/common/landing.js';

export function FaqSection() {
  const [openIndex, setOpenIndex] = useState(0);

  return (
    <section aria-labelledby="faq-heading" className="mx-auto max-w-5xl">
      <Reveal className="rounded-2xl border border-border-subtle bg-surface-primary p-4 shadow-card sm:p-8">
        <p className="text-label-sm uppercase tracking-[0.14em] text-brand-primary">
          Frequently asked
        </p>
        <h2 id="faq-heading" className="mt-2 text-headline-md text-text-primary sm:text-headline-lg">
          Questions, answered
        </h2>
        <p className="mt-2 max-w-2xl text-body-md leading-relaxed text-text-secondary">
          Everything about supported formats, processing safety, and what happens to your files.
        </p>

        <Stagger className="mt-6 overflow-hidden rounded-xl border border-border-subtle">
          {HOME_FAQS.map((item, index) => {
            const isOpen = openIndex === index;
            const triggerId = `faq-trigger-${index}`;
            const panelId = `faq-panel-${index}`;

            return (
              <StaggerItem
                key={item.question}
                variants={fadeUp}
                className={cn(
                  'group border-b border-border-subtle transition-[background-color,box-shadow] duration-300 last:border-b-0',
                  isOpen
                    ? 'bg-surface-secondary shadow-[inset_3px_0_0_0_#5145E5]'
                    : 'hover:bg-surface-secondary/70',
                )}
              >
                <h3>
                  <button
                    type="button"
                    id={triggerId}
                    aria-expanded={isOpen}
                    aria-controls={panelId}
                    onClick={() => setOpenIndex(isOpen ? null : index)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-4 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand-primary/40 sm:gap-4 sm:px-5 sm:py-5"
                  >
                    <span
                      className={cn(
                        'min-w-0 break-words text-body-md font-semibold transition-colors duration-200 sm:text-body-lg',
                        isOpen ? 'text-brand-primary' : 'text-text-primary',
                      )}
                    >
                      {item.question}
                    </span>
                    <span
                      aria-hidden="true"
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full border transition-[background-color,border-color,color,transform] duration-300 ease-out',
                        isOpen
                          ? 'rotate-45 border-transparent bg-gradient-brand text-white'
                          : 'border-border-subtle text-text-muted group-hover:border-brand-primary-border group-hover:text-brand-primary',
                      )}
                    >
                      <Plus className="h-4 w-4" />
                    </span>
                  </button>
                </h3>
                <div
                  id={panelId}
                  role="region"
                  aria-labelledby={triggerId}
                  className={cn(
                    'grid transition-[grid-template-rows,opacity] duration-300 ease-out',
                    isOpen ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0',
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="break-words px-4 pb-5 pr-10 text-body-sm leading-relaxed text-text-secondary sm:px-5 sm:pr-12 sm:text-body-md">
                      {item.answer}
                    </p>
                  </div>
                </div>
              </StaggerItem>
            );
          })}
        </Stagger>
      </Reveal>
    </section>
  );
}