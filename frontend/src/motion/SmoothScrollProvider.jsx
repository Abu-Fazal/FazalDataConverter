import { useEffect } from 'react';
import Lenis from 'lenis';

/**
 * Site-wide Lenis smooth scrolling (wheel, trackpad, touch).
 * Initialises client-side only and stays off entirely for
 * `prefers-reduced-motion` users so native scrolling remains the fallback.
 */
let lenisInstance = null;

export function getLenis() {
  return lenisInstance;
}

export function scrollToTop({ smooth = true } = {}) {
  const lenis = getLenis();
  if (lenis) {
    lenis.scrollTo(0, { immediate: !smooth, force: true });
    return;
  }
  window.scrollTo({ top: 0, behavior: smooth ? 'smooth' : 'auto' });
}

export function scrollToElement(target, { offset = 0, smooth = true } = {}) {
  const element = typeof target === 'string' ? document.getElementById(target) : target;
  if (!element) return;
  const lenis = getLenis();
  if (lenis) {
    lenis.scrollTo(element, { offset, immediate: !smooth, duration: 0.9 });
    return;
  }
  element.scrollIntoView({ behavior: smooth ? 'smooth' : 'auto', block: 'start' });
}

export function SmoothScrollProvider() {
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;

    // Touch-only devices keep native momentum scrolling: hijacking touch with
    // Lenis costs a JS frame every 16ms and makes phones measurably slower.
    const coarseOnly = window.matchMedia('(hover: none) and (pointer: coarse)').matches;
    const lenis = coarseOnly
      ? null
      : new Lenis({
          lerp: 0.085,
          duration: 1.15,
          smoothWheel: true,
          wheelMultiplier: 1,
          autoRaf: false,
          autoResize: true,
        });
    if (lenis) lenisInstance = lenis;

    // In-page hash links (legal TOC, footer deep links) glide instead of jumping.
    const onAnchorClick = (event) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target.closest?.('a[href^="#"]');
      if (!anchor) return;
      const id = decodeURIComponent(anchor.getAttribute('href').slice(1));
      const target = id ? document.getElementById(id) : null;
      if (!target) return;
      event.preventDefault();
      window.history.pushState(null, '', `#${id}`);
      if (lenis) {
        lenis.scrollTo(target, { duration: 1 });
      } else {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    };
    document.addEventListener('click', onAnchorClick);

    if (!lenis) {
      return () => document.removeEventListener('click', onAnchorClick);
    }

    // Radix dialogs, the mobile nav drawer and the admin drawer lock body
    // scrolling inline; pause Lenis so wheel input cannot fight the lock.
    const syncLock = () => {
      if (document.body.style.overflow === 'hidden') {
        lenis.stop();
      } else {
        lenis.start();
      }
    };
    const observer = new MutationObserver(syncLock);
    observer.observe(document.body, { attributes: true, attributeFilter: ['style'] });
    syncLock();

    let frame = window.requestAnimationFrame(function loop(time) {
      lenis.raf(time);
      frame = window.requestAnimationFrame(loop);
    });

    return () => {
      document.removeEventListener('click', onAnchorClick);
      observer.disconnect();
      window.cancelAnimationFrame(frame);
      lenis.destroy();
      if (lenisInstance === lenis) lenisInstance = null;
    };
  }, []);

  return null;
}
