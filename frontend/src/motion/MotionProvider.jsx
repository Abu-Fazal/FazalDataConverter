import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';
import { DURATION, EASE } from './tokens.js';

export function MotionProvider({ children }) {
  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user" transition={{ duration: DURATION.base, ease: EASE }}>
        {children}
      </MotionConfig>
    </LazyMotion>
  );
}