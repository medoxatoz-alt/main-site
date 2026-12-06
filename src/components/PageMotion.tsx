'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Animate content only: fixed navigation and modal containing blocks stay stable. */
export default function PageMotion() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname.startsWith('/admin') || pathname.startsWith('/vendor')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const animations = Array.from(document.querySelectorAll('main > div:not([role="dialog"])'))
      .filter(el => !['fixed', 'sticky'].includes(getComputedStyle(el).position))
      .map(el => el.animate([{ opacity: 0.55 }, { opacity: 1 }], {
        duration: 220, easing: 'ease-out',
      }));
    return () => animations.forEach(animation => animation.cancel());
  }, [pathname]);
  return null;
}
