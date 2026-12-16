'use client';

import { useEffect, useState, useCallback, useRef } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import api from '@/lib/api';

export interface BannerSlide {
  id: string;
  imageUrl: string;
  title?: string;
  linkUrl?: string;
  active?: boolean;
  order?: number;
}

let cachedBanners: BannerSlide[] | null = null;

export function invalidateBannersCache() {
  cachedBanners = null;
}

function safeBannerLink(value: string | undefined): string | null {
  if (!value || /[\\\u0000-\u001f]/.test(value)) return null;
  if (/^\/(?![\/\\])/.test(value)) return value;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : null;
  } catch { return null; }
}

export default function HeroCarousel() {
  const [slides, setSlides] = useState<BannerSlide[]>(() => cachedBanners || []);
  const [loading, setLoading] = useState(() => !cachedBanners);
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [autoPlay, setAutoPlay] = useState(false);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const swiped = useRef(false);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const sync = () => setAutoPlay(!media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/banners')
      .then((res) => {
        const list: BannerSlide[] = res.data?.banners || [];
        cachedBanners = list;
        if (active) {
          setSlides(list);
          setIndex(0);
        }
      })
      .catch(() => {
        // Keep empty/cached state silently
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const total = slides.length;

  const next = useCallback(() => {
    if (total <= 1) return;
    setIndex((prev) => (prev + 1) % total);
  }, [total]);

  const prev = useCallback(() => {
    if (total <= 1) return;
    setIndex((prev) => (prev - 1 + total) % total);
  }, [total]);

  useEffect(() => {
    if (total <= 1 || paused || !autoPlay) return;
    const timer = setInterval(() => { if (!document.hidden) next(); }, 5000);
    return () => clearInterval(timer);
  }, [total, paused, autoPlay, next]);

  if (loading) {
    return (
      <div className="px-4 md:px-0">
        <div className="w-full aspect-[18/5] rounded-2xl md:rounded-3xl bg-gray-200 animate-pulse" />
      </div>
    );
  }

  if (total === 0) {
    return (
      <div className="px-4 md:px-0">
        <div className="relative overflow-hidden rounded-2xl md:rounded-3xl bg-[#14181d] select-none">
          <img
            src="/fallback/hero_banner.png"
            alt="MedoxAtoZ"
            className="w-full aspect-[18/5] object-cover block"
          />
        </div>
      </div>
    );
  }

  return (
    <div
      className="px-4 md:px-0"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocusCapture={() => setPaused(true)}
      onBlurCapture={e => { if (!e.currentTarget.contains(e.relatedTarget)) setPaused(false); }}
      onClickCapture={e => { if (swiped.current) { e.preventDefault(); swiped.current = false; } }}
      onTouchStart={e => {
        const touch = e.touches[0];
        touchStart.current = { x: touch.clientX, y: touch.clientY };
        swiped.current = false;
        setPaused(true);
      }}
      onTouchEnd={(e) => {
        const start = touchStart.current;
        if (!start) return;
        const touch = e.changedTouches[0];
        const diff = start.x - touch.clientX;
        if (Math.abs(diff) > 40 && Math.abs(diff) > Math.abs(start.y - touch.clientY) * 1.2) {
          swiped.current = true;
          if (diff > 0) next();
          else prev();
        }
        touchStart.current = null;
        setPaused(false);
      }}
      onTouchCancel={() => { touchStart.current = null; setPaused(false); }}
    >
      <div className="relative overflow-hidden rounded-2xl md:rounded-3xl bg-[#14181d] select-none">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {slides.map((slide) => {
            const img = (
              <img
                src={slide.imageUrl}
                alt={slide.title || 'Promotional banner'}
                onError={(e) => {
                  const target = e.currentTarget;
                  if (!target.src.endsWith('/fallback/hero_banner.png')) {
                    target.src = '/fallback/hero_banner.png';
                  }
                }}
                className="w-full aspect-[18/5] object-cover block"
              />
            );

            const safeLink = safeBannerLink(slide.linkUrl);
            if (safeLink) {
              const isExternal = /^https:\/\//i.test(safeLink);
              return (
                <div key={slide.id} className="w-full shrink-0" inert={slides.indexOf(slide) !== index} aria-hidden={slides.indexOf(slide) !== index}>
                  {isExternal ? (
                    <a href={safeLink} target="_blank" rel="noopener noreferrer" className="block w-full">
                      {img}
                    </a>
                  ) : (
                    <Link href={safeLink} className="block w-full">
                      {img}
                    </Link>
                  )}
                </div>
              );
            }

            return (
              <div key={slide.id} className="w-full shrink-0">
                {img}
              </div>
            );
          })}
        </div>

        {total > 1 && (
          <>
            <button
              type="button"
              onClick={prev}
              aria-label="Previous banner"
              className="absolute left-3 md:left-4 top-1/2 -translate-y-1/2 w-8 h-8 md:w-10 md:h-10 rounded-full bg-white text-ink shadow-md hover:scale-105 active:scale-95 transition flex items-center justify-center"
            >
              <ChevronLeft className="w-4 h-4 md:w-5 md:h-5" />
            </button>
            <button
              type="button"
              onClick={next}
              aria-label="Next banner"
              className="absolute right-3 md:right-4 top-1/2 -translate-y-1/2 w-8 h-8 md:w-10 md:h-10 rounded-full bg-white text-ink shadow-md hover:scale-105 active:scale-95 transition flex items-center justify-center"
            >
              <ChevronRight className="w-4 h-4 md:w-5 md:h-5" />
            </button>
          </>
        )}
      </div>

      {total > 1 && (
        <div className="flex items-center justify-center gap-1.5 mt-3">
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Go to slide ${i + 1}`}
              aria-current={i === index ? 'true' : undefined}
              className="w-11 h-11 grid place-items-center rounded-full"
            >
              <span className={`h-1.5 rounded-full transition-[width,background-color] duration-200 ${i === index ? 'w-5 bg-gold-ink' : 'w-1.5 bg-gray-300'}`} />
            </button>
          ))}
          <button type="button" onClick={() => setAutoPlay(value => !value)} aria-label={autoPlay ? 'Pause banners' : 'Play banners'} className="pressable w-11 h-11 grid place-items-center rounded-full text-text-muted hover:bg-gray-100">
            {autoPlay ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
          </button>
        </div>
      )}
    </div>
  );
}
