'use client';

import { useEffect, useLayoutEffect, useState, useRef, useCallback } from 'react';
import Link from 'next/link';
import { getCategoriesCached } from '@/lib/api';
import { usePathname } from 'next/navigation';
import Sheet from '@/components/ui/Sheet';
import {
  LayoutGrid,
  Scissors,
  Microscope,
  HeartPulse,
  Building2,
  Home as HomeIcon,
  Palette,
  Flame,
  Zap,
  SoapDispenserDroplet,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Search,
} from 'lucide-react';

// Maps category IDs or keywords to line icons

export const getCategoryIcon = (id: string, name: string) => {
  const lowerId = (id || '').toLowerCase();
  const lowerName = (name || '').toLowerCase();

  if (lowerId === 'for-you' || lowerId === 'all') return LayoutGrid;
  if (lowerId.includes('skin') || lowerName.includes('skin') || lowerName.includes('hair')) return SoapDispenserDroplet;
  if (lowerId.includes('derma') || lowerName.includes('derma')) return Zap;
  if (lowerId.includes('makeup') || lowerName.includes('makeup') || lowerName.includes('beauty')) return Palette;
  if (lowerId.includes('hosp') || lowerName.includes('hosp') || lowerName.includes('dept') || lowerId.includes('medical-products')) return Building2;
  if (lowerId.includes('surg') || lowerName.includes('surg')) return Scissors;
  if (lowerId.includes('diag') || lowerName.includes('diag') || lowerName.includes('test')) return Microscope;
  if (lowerId.includes('health') || lowerName.includes('wellness') || lowerName.includes('pharma')) return HeartPulse;
  if (lowerId.includes('home') || lowerName.includes('lifestyle')) return HomeIcon;
  if (lowerId.includes('puja') || lowerName.includes('heal') || lowerName.includes('spiritual')) return Flame;
  
  return LayoutGrid;
};

export default function MegaMenu() {
  const [categoriesConfig, setCategoriesConfig] = useState<{
    mainCategories: { id: string; name: string }[];
    subcategories: Record<string, { id: string; name: string }[]>;
  }>({ mainCategories: [], subcategories: {} });
  const [loading, setLoading] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [searchDrawerQuery, setSearchDrawerQuery] = useState('');
  const [expandedMobileCat, setExpandedMobileCat] = useState<string | null>(null);
  const [hoveredDesktopCat, setHoveredDesktopCat] = useState<string | null>(null);
  const pathname = usePathname();
  const leaveTimeout = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activeItemRef = useRef<HTMLLIElement | null>(null);
  const [showLeftScroll, setShowLeftScroll] = useState(false);
  const [showRightScroll, setShowRightScroll] = useState(false);
  const [notchRect, setNotchRect] = useState<{ left: number; width: number } | null>(null);

  const checkScroll = () => {
    if (scrollContainerRef.current) {
      const { scrollLeft, scrollWidth, clientWidth } = scrollContainerRef.current;
      setShowLeftScroll(scrollLeft > 4);
      setShowRightScroll(Math.ceil(scrollLeft + clientWidth) < scrollWidth - 6);
    }
  };

  const measureNotch = useCallback(() => {
    const activeEl = activeItemRef.current;
    const trackEl = trackRef.current;
    if (!activeEl || !trackEl) {
      setNotchRect(null);
      return;
    }
    const labelEl = activeEl.querySelector('[data-tab-label]') as HTMLElement | null;
    const labelWidth = labelEl ? labelEl.offsetWidth : activeEl.offsetWidth;
    const width = Math.max(88, Math.min(activeEl.offsetWidth + 18, labelWidth + 46));
    const center = activeEl.offsetLeft + activeEl.offsetWidth / 2;
    const left = Math.max(0, center - width / 2);
    setNotchRect({ left, width });
  }, []);

  useEffect(() => {
    checkScroll();
    const onResize = () => {
      checkScroll();
      measureNotch();
    };
    window.addEventListener('resize', onResize);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(onResize) : null;
    if (ro && trackRef.current) ro.observe(trackRef.current);
    return () => {
      window.removeEventListener('resize', onResize);
      ro?.disconnect();
    };
  }, [categoriesConfig.mainCategories.length, measureNotch]);

  const scrollByAmount = (offset: number) => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollBy({ left: offset, behavior: 'smooth' });
    }
  };

  useEffect(() => {
    const fetchCategories = async () => {
      try {
        const data = await getCategoriesCached();
        setCategoriesConfig(data);
      } catch (err) {
        console.error('Failed to fetch categories', err);
      } finally {
        setLoading(false);
      }
    };
    fetchCategories();
  }, []);

  const getCatUrl = (mainCat: { id: string }, subCatId?: string) => {
    let url = `/categories/${encodeURIComponent(mainCat.id)}`;
    if (subCatId) {
      url += `?subCategory=${encodeURIComponent(subCatId)}`;
    }
    return url;
  };

  const handleMouseEnterCat = (catId: string) => {
    if (leaveTimeout.current) clearTimeout(leaveTimeout.current);
    setHoveredDesktopCat(catId);
  };

  const handleMouseLeaveMenu = () => {
    leaveTimeout.current = setTimeout(() => {
      setHoveredDesktopCat(null);
    }, 120);
  };

  const handleMouseEnterPanel = () => {
    if (leaveTimeout.current) clearTimeout(leaveTimeout.current);
  };

  const { mainCategories, subcategories } = categoriesConfig;
  const activeDropdown = hoveredDesktopCat ? subcategories[hoveredDesktopCat] || [] : [];
  const isCatActivePage = (catId: string) => {
    if (!pathname) return false;
    const target = `/categories/${encodeURIComponent(catId)}`.toLowerCase();
    const current = pathname.toLowerCase();
    return current === target || current.startsWith(`${target}/`);
  };

  const isForYouActive = pathname === '/' || pathname === '';

  // Close any open desktop hover dropdown when scrolling or pressing Escape, and clear timeout on unmount.
  useEffect(() => {
    const handleScroll = () => {
      if (hoveredDesktopCat) setHoveredDesktopCat(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHoveredDesktopCat(null);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('keydown', handleKeyDown);
      if (leaveTimeout.current) clearTimeout(leaveTimeout.current);
    };
  }, [hoveredDesktopCat]);

  // Auto-scroll active item into view & re-measure curved notch on mount or route shift
  useLayoutEffect(() => {
    measureNotch();
  }, [pathname, categoriesConfig.mainCategories.length, loading, measureNotch]);

  useLayoutEffect(() => {
    const container = scrollContainerRef.current;
    const active = activeItemRef.current;
    if (!container) return;
    if (pathname === '/' || pathname === '') {
      container.scrollTo({ left: 0, behavior: 'instant' });
    } else if (active) {
      const item = active.getBoundingClientRect();
      const bounds = container.getBoundingClientRect();
      const left = container.scrollLeft + item.left - bounds.left - (bounds.width - item.width) / 2;
      container.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
    }
    checkScroll();
  }, [pathname, categoriesConfig.mainCategories.length]);

  // Close the drawer when navigating.
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  const shortName = (name: string) =>
    name
      .replace('All Hosp Dept Wise Products', 'Hospital Supplies')
      .replace('Healing Puja Products', 'Healing & Puja')
      .replace('Makeup & Beauty Products', 'Makeup & Beauty');

  if (loading) {
    return (
      <div className="bg-nav-bg">
        <div className="max-w-[1500px] mx-auto px-4 pt-2.5 pb-1 flex items-center gap-4 overflow-hidden">
          {Array.from({ length: 9 }).map((_, i) => (
            <div key={i} className="flex flex-col items-center gap-2 shrink-0 min-w-[76px]">
              <div className="w-9 h-9 md:w-10 md:h-10 rounded-xl bg-white/[0.06] animate-pulse" />
              <div className="w-12 h-3 bg-white/[0.06] rounded animate-pulse mb-2" />
            </div>
          ))}
        </div>
        <div className="bg-[#171b22] border-b border-white/[0.06] py-1.5 px-4 text-center">
          <div className="h-4 w-72 mx-auto bg-white/[0.05] rounded animate-pulse" />
        </div>
      </div>
    );
  }

  const renderItem = ({
    href,
    onClick,
    icon: Icon,
    label,
    title,
    active,
    highlighted,
  }: {
    href?: string;
    onClick?: () => void;
    icon: React.ElementType;
    label: string;
    title?: string;
    active: boolean;
    highlighted?: boolean;
  }) => {
    const on = active || highlighted;
    const inner = (
      <>
        <span
          className={`w-9 h-9 md:w-10 md:h-10 rounded-xl grid place-items-center transition-all duration-200 ${
            active
              ? 'bg-gold-primary text-ink shadow-sm'
              : on
                ? 'bg-white/[0.1] text-white'
                : 'bg-transparent text-white/70 group-hover/item:bg-white/[0.08] group-hover/item:text-white'
          }`}
        >
          <Icon className="w-[19px] h-[19px] stroke-[1.9]" />
        </span>
        <span
          data-tab-label
          title={title}
          className={`mt-1.5 h-[30px] lg:h-[34px] flex items-center justify-center px-2 text-center text-[11.5px] leading-tight whitespace-nowrap lg:whitespace-normal lg:break-words lg:w-full transition-colors ${
            active
              ? 'text-gold-primary font-semibold'
              : on
                ? 'text-white font-semibold'
                : 'text-white/65 font-medium group-hover/item:text-white'
          }`}
        >
          {label}
        </span>
      </>
    );
    const cls =
      'pressable group/item relative z-10 flex flex-col items-center justify-end min-w-[76px] lg:w-full px-2 pt-2.5 pb-0 border-none bg-transparent';
    return href ? (
      <Link href={href} className={cls} aria-current={active ? 'page' : undefined}>{inner}</Link>
    ) : (
      <button type="button" onClick={onClick} className={cls}>{inner}</button>
    );
  };

  const hoveredCat = mainCategories.find((c) => c.id === hoveredDesktopCat);

  return (
    <>
      {/* Category strip */}
      <div
        className="bg-nav-bg relative z-30 select-none"
        onMouseLeave={handleMouseLeaveMenu}
      >
        <div className="relative">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-x-0 bottom-0 h-[1.5px] bg-[#9a812e]"
          />
          <div className="w-full max-w-[1500px] mx-auto relative z-10">
          {showLeftScroll && (
            <button
              onClick={() => scrollByAmount(-280)}
              aria-label="Scroll left"
              className="flex lg:hidden absolute left-0 top-0 bottom-0 z-20 w-8 md:w-10 items-center justify-start pl-1 bg-gradient-to-r from-nav-bg via-nav-bg to-transparent text-white/60 hover:text-white border-none"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
          )}

          <div
            ref={scrollContainerRef}
            onScroll={checkScroll}
            className="overflow-x-auto no-scrollbar"
            style={{ WebkitOverflowScrolling: 'touch' }}
          >
            <div ref={trackRef} className="relative inline-flex min-w-full items-stretch">
              <ul className="flex items-stretch w-full gap-1 px-3 md:px-4 lg:justify-between">
                <li
                  ref={isForYouActive ? activeItemRef : null}
                  className="shrink-0 lg:flex-1 lg:min-w-0 flex justify-center"
                  onMouseEnter={() => setHoveredDesktopCat(null)}
                >
                  {isForYouActive
                    ? renderItem({
                        onClick: () => setIsMobileMenuOpen(true),
                        icon: LayoutGrid,
                        label: 'All',
                        active: true,
                      })
                    : renderItem({
                        href: '/',
                        icon: LayoutGrid,
                        label: 'All',
                        active: false,
                      })}
                </li>

                {mainCategories.map((mainCat) => {
                  const isCurrentPage = isCatActivePage(mainCat.id);
                  const IconComponent = getCategoryIcon(mainCat.id, mainCat.name);
                  return (
                    <li
                      key={mainCat.id}
                      ref={isCurrentPage ? activeItemRef : null}
                      className="shrink-0 lg:flex-1 lg:min-w-0 flex justify-center"
                      onMouseEnter={() => handleMouseEnterCat(mainCat.id)}
                      onFocus={() => handleMouseEnterCat(mainCat.id)}
                      onBlur={(e) => {
                        if (!e.currentTarget.parentElement?.contains(e.relatedTarget as Node)) {
                          handleMouseLeaveMenu();
                        }
                      }}
                    >
                      {renderItem({
                        href: getCatUrl(mainCat),
                        icon: IconComponent,
                        label: shortName(mainCat.name),
                        title: mainCat.name,
                        active: isCurrentPage,
                        highlighted: hoveredDesktopCat === mainCat.id,
                      })}
                    </li>
                  );
                })}
              </ul>

              {/* Curved tab shifter border & fill */}
              {notchRect && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-[30px] flex items-end z-0"
                >
                  <div
                    className="h-full border-b-[1.5px] border-[#9a812e] transition-[width] duration-300 ease-[var(--ease-out-expo)] shrink-0"
                    style={{ width: notchRect.left }}
                  />
                  <div
                    className="h-[30px] shrink-0 transition-[width] duration-300 ease-[var(--ease-out-expo)]"
                    style={{ width: notchRect.width }}
                  >
                    <svg
                      viewBox="0 0 140 30"
                      preserveAspectRatio="none"
                      className="w-full h-full block"
                    >
                      <path
                        d="M 0 30 L 0 29.25 C 10 29.25, 10 1.5, 22 1.5 L 118 1.5 C 130 1.5, 130 29.25, 140 29.25 L 140 30 Z"
                        fill="#171b22"
                      />
                      <path
                        d="M 0 29.25 C 10 29.25, 10 1.5, 22 1.5 L 118 1.5 C 130 1.5, 130 29.25, 140 29.25"
                        fill="none"
                        stroke="#9a812e"
                        strokeWidth="1.5"
                        vectorEffect="non-scaling-stroke"
                      />
                    </svg>
                  </div>
                  <div className="flex-1 h-full border-b-[1.5px] border-[#9a812e]" />
                </div>
              )}
            </div>
          </div>

          {showRightScroll && (
            <button
              onClick={() => scrollByAmount(280)}
              aria-label="Scroll right"
              className="flex lg:hidden absolute right-0 top-0 bottom-0 z-20 w-6 md:w-10 items-center justify-end pr-1 bg-gradient-to-l from-nav-bg via-nav-bg to-transparent text-white/60 hover:text-white border-none"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          )}
          </div>
        </div>

        {/* Slim trust strip seamlessly connected to the active tab pocket */}
        <div className="bg-[#171b22] border-b border-white/[0.06] py-1.5 px-4 text-center">
          <p className="text-[11px] md:text-[12px] font-medium text-white/80 tracking-wide">
            100% Genuine Supplies <span className="mx-1.5 text-gold-primary/60">|</span> Wholesale Prices <span className="mx-1.5 text-gold-primary/60">|</span> Pan-India Delivery
          </p>
        </div>

        {/* Desktop mega dropdown */}
        <div
          className={`hidden md:block absolute top-full inset-x-0 z-50 transition-[opacity,transform] duration-200 ease-[var(--ease-out-expo)] ${
            hoveredCat ? 'opacity-100 translate-y-0 pointer-events-auto' : 'opacity-0 -translate-y-1 pointer-events-none'
          }`}
          onMouseEnter={handleMouseEnterPanel}
          onMouseLeave={handleMouseLeaveMenu}
        >
          {hoveredCat && (
            <div className="bg-[#171b22] border-t border-white/[0.06] shadow-[0_24px_48px_-12px_rgba(0,0,0,0.5)] rounded-b-2xl">
              <div className="max-w-[1500px] mx-auto px-6 lg:px-8 py-6">
                <div className="flex items-center justify-between pb-4 mb-4 border-b border-white/[0.08]">
                  <h3 className="text-white text-[15px] font-semibold">{hoveredCat.name}</h3>
                  <Link
                    href={getCatUrl(hoveredCat)}
                    className="inline-flex items-center gap-1 text-[13px] font-medium text-gold-primary hover:text-white transition-colors"
                  >
                    View all <ChevronRight className="w-4 h-4" />
                  </Link>
                </div>

                {activeDropdown.length > 0 ? (
                  <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-x-6 gap-y-0.5 max-h-[380px] overflow-y-auto custom-scrollbar pr-2">
                    {activeDropdown.map((subCat) => (
                      <Link
                        key={subCat.id}
                        href={getCatUrl(hoveredCat, subCat.id)}
                        className="block truncate text-[14px] text-white/60 hover:text-white hover:bg-white/[0.06] rounded-md px-2 py-2 transition-colors"
                      >
                        {subCat.name}
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-[14px] text-white/50 py-2">
                    Browse every product in this category.{' '}
                    <Link href={getCatUrl(hoveredCat)} className="text-gold-primary font-medium underline underline-offset-2">Explore</Link>
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* All categories drawer */}
      <Sheet
        open={isMobileMenuOpen}
        onClose={() => setIsMobileMenuOpen(false)}
        side="left"
        label="All categories"
        zIndex={5000}
        className="w-[86%] max-w-[380px]"
      >
        <div className="pt-safe shrink-0 border-b border-line">
          <div className="h-14 px-4 flex items-center justify-between">
            <h2 className="text-[17px] font-semibold text-ink">Categories</h2>
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="pressable -mr-2 w-10 h-10 grid place-items-center rounded-full text-gray-500 hover:bg-gray-100 border-none bg-transparent"
              aria-label="Close categories"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
          <div className="px-4 pb-3">
            <div className="flex items-center h-10 bg-gray-100 rounded-xl px-3">
              <Search className="w-4 h-4 text-gray-400 mr-2 shrink-0" />
              <input
                type="text"
                value={searchDrawerQuery}
                onChange={(e) => setSearchDrawerQuery(e.target.value)}
                placeholder="Find a category"
                className="bg-transparent border-none outline-none text-ink text-[15px] w-full placeholder:text-gray-400"
              />
              {searchDrawerQuery && (
                <button onClick={() => setSearchDrawerQuery('')} className="text-gray-400 hover:text-ink border-none bg-transparent" aria-label="Clear">
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain custom-scrollbar py-2 pb-safe">
          <Link
            href="/"
            onClick={() => setIsMobileMenuOpen(false)}
            className={`flex items-center gap-3 mx-2 px-3 h-12 rounded-xl transition-colors ${
              isForYouActive ? 'bg-gray-100 text-ink font-semibold' : 'text-ink hover:bg-gray-50'
            }`}
          >
            <LayoutGrid className="w-[18px] h-[18px] text-gray-500" />
            <span className="flex-1 text-[15px]">All products</span>
          </Link>

          {mainCategories
            .filter((c) => !searchDrawerQuery || c.name.toLowerCase().includes(searchDrawerQuery.toLowerCase()))
            .map((mainCat) => {
              const subs = subcategories[mainCat.id] || [];
              const isExpanded = expandedMobileCat === mainCat.id;
              const isCurrent = isCatActivePage(mainCat.id);
              const Icon = getCategoryIcon(mainCat.id, mainCat.name);

              const row = `flex items-center gap-3 w-[calc(100%-16px)] mx-2 px-3 h-12 rounded-xl text-left transition-colors border-none ${
                isCurrent ? 'bg-gray-100 font-semibold' : 'bg-transparent hover:bg-gray-50'
              }`;

              return (
                <div key={mainCat.id}>
                  {subs.length > 0 ? (
                    <button
                      onClick={() => setExpandedMobileCat((prev) => (prev === mainCat.id ? null : mainCat.id))}
                      className={row}
                      aria-expanded={isExpanded}
                    >
                      <Icon className="w-[18px] h-[18px] text-gray-500 shrink-0" />
                      <span className="flex-1 text-[15px] text-ink truncate">{mainCat.name}</span>
                      <ChevronDown className={`w-4 h-4 text-gray-400 shrink-0 transition-transform duration-300 ease-[var(--ease-out-expo)] ${isExpanded ? 'rotate-180' : ''}`} />
                    </button>
                  ) : (
                    <Link href={getCatUrl(mainCat)} onClick={() => setIsMobileMenuOpen(false)} className={row}>
                      <Icon className="w-[18px] h-[18px] text-gray-500 shrink-0" />
                      <span className="flex-1 text-[15px] text-ink truncate">{mainCat.name}</span>
                      <ChevronRight className="w-4 h-4 text-gray-300 shrink-0" />
                    </Link>
                  )}

                  {/* Smooth accordion using grid-rows trick (animates to auto height) */}
                  <div
                    className={`grid transition-[grid-template-rows,opacity] duration-300 ease-[var(--ease-out-expo)] ${
                      isExpanded ? 'grid-rows-[1fr] opacity-100' : 'grid-rows-[0fr] opacity-0'
                    }`}
                  >
                    <div className="overflow-hidden">
                      <div className="ml-[42px] mr-2 py-1 border-l border-line">
                        <Link
                          href={getCatUrl(mainCat)}
                          onClick={() => setIsMobileMenuOpen(false)}
                          className="block pl-4 py-2.5 text-[14px] font-medium text-ink"
                        >
                          View all
                        </Link>
                        {subs.map((subCat) => (
                          <Link
                            key={subCat.id}
                            href={getCatUrl(mainCat, subCat.id)}
                            onClick={() => setIsMobileMenuOpen(false)}
                            className="block pl-4 py-2.5 text-[14px] text-gray-600 active:bg-gray-50 hover:text-ink transition-colors"
                          >
                            {subCat.name}
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      </Sheet>
    </>
  );
}

