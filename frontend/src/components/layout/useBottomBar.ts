import { useLayoutEffect, useRef } from 'react';

/**
 * For a page's fixed bottom action bar.
 *
 * Publishes the bar's live height as `--bottombar-h` on <html>, so floating
 * notices (save status, toasts) sit above the bar instead of under it, and
 * pads the end of the page by the same amount, so the last row of content can
 * always be scrolled clear of the bar, however tall it wraps on a phone.
 */
export function useBottomBar<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const root = document.documentElement;
    const apply = () => {
      const h = Math.ceil(el.getBoundingClientRect().height);
      root.style.setProperty('--bottombar-h', `${h}px`);
      document.body.style.paddingBottom = `${h}px`;
    };
    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(apply) : null;
    ro?.observe(el);
    return () => {
      ro?.disconnect();
      root.style.removeProperty('--bottombar-h');
      document.body.style.paddingBottom = '';
    };
  }, []);
  return ref;
}
