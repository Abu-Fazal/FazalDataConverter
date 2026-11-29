import { DURATION, EASE, DISTANCE, STAGGER } from './tokens.js';

export const fadeIn = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { duration: DURATION.base, ease: EASE } },
};

export const fadeDown = {
  hidden: { opacity: 0, y: -DISTANCE.sm },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE } },
};

export const fadeUp = {
  hidden: { opacity: 0, y: DISTANCE.md },
  visible: { opacity: 1, y: 0, transition: { duration: DURATION.base, ease: EASE } },
};

export const scaleIn = {
  hidden: { opacity: 0, scale: 0.98 },
  visible: { opacity: 1, scale: 1, transition: { duration: DURATION.base, ease: EASE } },
};

export const drawerItem = {
  hidden: { opacity: 0, x: DISTANCE.sm },
  visible: { opacity: 1, x: 0, transition: { duration: DURATION.fast, ease: EASE } },
};

export const staggerContainer = (stagger = STAGGER, delayChildren = 0) => ({
  hidden: {},
  visible: { transition: { staggerChildren: stagger, delayChildren } },
});