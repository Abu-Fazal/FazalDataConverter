import { m } from 'motion/react';
import { fadeUp, staggerContainer } from './variants.js';
import { STAGGER, VIEWPORT } from './tokens.js';

export function Reveal({ as = 'div', children, className, variants = fadeUp, delay = 0, ...props }) {
  const Comp = m[as];
  return (
    <Comp
      data-motion
      initial="hidden"
      whileInView="visible"
      viewport={VIEWPORT}
      variants={variants}
      transition={{ delay }}
      className={className}
      {...props}
    >
      {children}
    </Comp>
  );
}

export function Stagger({ as = 'div', children, className, stagger = STAGGER, delay = 0, ...props }) {
  const Comp = m[as];
  return (
    <Comp
      data-motion
      initial="hidden"
      whileInView="visible"
      viewport={VIEWPORT}
      variants={staggerContainer(stagger, delay)}
      className={className}
      {...props}
    >
      {children}
    </Comp>
  );
}

export function StaggerItem({ as = 'div', children, className, variants = fadeUp, ...props }) {
  const Comp = m[as];
  return (
    <Comp data-motion variants={variants} className={className} {...props}>
      {children}
    </Comp>
  );
}