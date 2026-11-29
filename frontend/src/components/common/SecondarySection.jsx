import { m } from 'motion/react';
import { BadgeCheck, ShieldCheck, Zap } from 'lucide-react';
import { cn } from '@/components/ui/utils.js';
import { Stagger, StaggerItem } from '@/motion/Reveal.jsx';
import { DURATION, EASE } from '@/motion/tokens.js';
import { fadeUp } from '@/motion/variants.js';

const features = [
  {
    icon: ShieldCheck,
    title: 'Secure',
    description: 'Bank-level encryption and ownership validation per userId. No unauthorized access.',
    iconClass: 'bg-brand-primary-soft text-brand-primary',
    barClass: 'bg-gradient-brand',
    hoverBorder: 'hover:border-brand-primary-border',
  },
  {
    icon: Zap,
    title: 'Fast',
    description: 'Conversion processing: up to 50MB files within 60 seconds per PRD specifications.',
    iconClass: 'bg-accent-cyan-soft text-accent-cyan-dark',
    barClass: 'bg-gradient-indigo-cyan',
    hoverBorder: 'hover:border-accent-cyan-border',
  },
  {
    icon: BadgeCheck,
    title: 'Trusted',
    description: '1-year immutable audit logs. Security logs read-only with mandatory retention.',
    iconClass: 'bg-brand-secondary-soft text-brand-secondary',
    barClass: 'bg-gradient-violet-pink',
    hoverBorder: 'hover:border-brand-secondary-border',
  },
];

export function SecondarySection() {
  return (
    <Stagger as="section" aria-label="Product highlights" className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {features.map((feature) => {
        const Icon = feature.icon;
        return (
          <StaggerItem key={feature.title} variants={fadeUp} className="h-full">
            <m.div
              whileHover={{ y: -6 }}
              transition={{ duration: DURATION.base, ease: EASE }}
              className={cn(
                'group relative h-full overflow-hidden rounded-2xl border border-border-subtle bg-surface-primary p-6 shadow-card transition-[box-shadow,border-color] duration-300 hover:shadow-card-hover',
                feature.hoverBorder,
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-300 ease-out group-hover:scale-x-100',
                  feature.barClass,
                )}
              />
              <span
                className={cn(
                  'flex h-12 w-12 items-center justify-center rounded-xl transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110',
                  feature.iconClass,
                )}
              >
                <Icon className="h-6 w-6" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-headline-sm text-text-primary">{feature.title}</h3>
              <p className="mt-2 text-body-sm leading-relaxed text-text-secondary">
                {feature.description}
              </p>
            </m.div>
          </StaggerItem>
        );
      })}
    </Stagger>
  );
}