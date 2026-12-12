import { useEffect, useRef, useState, type TouchEvent } from 'react';
import { ChevronLeft, ChevronRight, ExternalLink, ImageIcon } from 'lucide-react';
import type { Banner } from '../types/deal';

interface HeroBannerCarouselProps {
  banners: Banner[];
  intervalMs?: number;
}

export function HeroBannerCarousel({ banners, intervalMs = 4000 }: HeroBannerCarouselProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const touchStartX = useRef<number | null>(null);

  const total = banners.length;
  const safeIndex = total > 0 ? activeIndex % total : 0;

  useEffect(() => {
    if (total <= 1 || isPaused) return;
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      return;
    }

    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % total);
    }, intervalMs);

    return () => window.clearInterval(timer);
  }, [total, isPaused, intervalMs]);

  if (total === 0) return null;

  function goPrev() {
    setActiveIndex((prev) => (prev - 1 + total) % total);
  }

  function goNext() {
    setActiveIndex((prev) => (prev + 1) % total);
  }

  function handleTouchStart(e: TouchEvent<HTMLDivElement>) {
    touchStartX.current = e.touches[0]?.clientX ?? null;
    setIsPaused(true);
  }

  function handleTouchEnd(e: TouchEvent<HTMLDivElement>) {
    const startX = touchStartX.current;
    touchStartX.current = null;
    setIsPaused(false);
    if (startX === null) return;
    const endX = e.changedTouches[0]?.clientX ?? startX;
    const diff = startX - endX;
    if (Math.abs(diff) > 36) {
      if (diff > 0) goNext();
      else goPrev();
    }
  }

  return (
    <section
      aria-label="Featured promotions"
      className="relative w-full rounded-[16px] overflow-hidden border border-[#EFE6DD] shadow-sm bg-[#1F1F1F] group"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      {/* Always Horizontal Aspect Ratio on Mobile, Tablet, and Desktop */}
      <div className="relative w-full aspect-[16/8.2] sm:aspect-[21/8] lg:aspect-[16/5.2] overflow-hidden">
        <div
          className="flex h-full w-full transition-transform duration-500 ease-[cubic-bezier(0.16,1,0.3,1)]"
          style={{ transform: `translateX(-${safeIndex * 100}%)` }}
        >
          {banners.map((banner) => {
            const hasOverlayText = Boolean(banner.title?.trim() || banner.subtitle?.trim());
            const hasValidLink = Boolean(banner.link_url && /^https:\/\//i.test(banner.link_url));
            const imgBroken = Boolean(failedImages[banner.id]);

            const content = (
              <div className="relative w-full h-full shrink-0">
                {!imgBroken && banner.image ? (
                  <img
                    src={banner.image}
                    alt={banner.title || 'Promotional banner poster'}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setFailedImages((prev) => ({
                        ...prev,
                        [banner.id]: true,
                      }))
                    }
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center gap-2 bg-gradient-to-br from-[#FF7A00] to-[#E53E00] text-white p-6">
                    <ImageIcon className="w-8 h-8 opacity-85" />
                    {banner.title && <span className="font-display text-lg font-bold text-center">{banner.title}</span>}
                  </div>
                )}

                {hasOverlayText && (
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent flex items-end">
                    <div className="p-4 sm:p-6 lg:p-8 max-w-2xl space-y-1">
                      {banner.title && (
                        <h2 className="font-display text-base sm:text-2xl lg:text-3xl font-bold text-white leading-tight [text-wrap:balance] line-clamp-2">
                          {banner.title}
                        </h2>
                      )}
                      {banner.subtitle && (
                        <p className="text-xs sm:text-sm text-white/90 line-clamp-2 max-w-xl">
                          {banner.subtitle}
                        </p>
                      )}
                    </div>
                  </div>
                )}

                {hasValidLink && (
                  <span className="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full bg-black/50 backdrop-blur-sm text-white text-[11px] font-medium px-2.5 py-1">
                    <span>Shop Offer</span>
                    <ExternalLink className="w-3 h-3" />
                  </span>
                )}
              </div>
            );

            if (hasValidLink) {
              return (
                <a
                  key={banner.id}
                  href={banner.link_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="w-full h-full shrink-0 block"
                >
                  {content}
                </a>
              );
            }

            return (
              <div key={banner.id} className="w-full h-full shrink-0">
                {content}
              </div>
            );
          })}
        </div>

        {/* Prev / Next Controls */}
        {total > 1 && (
          <>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Previous banner"
              className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white items-center justify-center backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Next banner"
              className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-black/45 hover:bg-black/65 text-white items-center justify-center backdrop-blur-sm opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
            >
              <ChevronRight className="w-5 h-5" />
            </button>

            {/* Indicator Dots */}
            <div className="absolute bottom-2.5 right-3 sm:right-5 flex items-center gap-1.5 bg-black/35 backdrop-blur-sm px-2.5 py-1.5 rounded-full">
              {banners.map((b, idx) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  aria-label={`Show banner ${idx + 1}`}
                  aria-current={idx === safeIndex ? 'true' : undefined}
                  className={`h-1.5 rounded-full transition-all duration-200 cursor-pointer ${
                    idx === safeIndex ? 'w-5 bg-white' : 'w-1.5 bg-white/55 hover:bg-white/80'
                  }`}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </section>
  );
}
