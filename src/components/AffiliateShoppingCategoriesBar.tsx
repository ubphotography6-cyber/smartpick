import { useRef, useState, type MouseEvent } from 'react';
import {
  Baby,
  BookOpen,
  Car,
  Dumbbell,
  Gamepad2,
  HeartPulse,
  Home,
  Laptop,
  LayoutGrid,
  Shirt,
  ShoppingBasket,
  Smartphone,
  Sparkles,
  Tv,
  Watch,
  type LucideIcon,
} from 'lucide-react';
import { AFFILIATE_CATEGORIES, type AffiliateCategoryIcon } from '../types/deal';

const ICON_MAP: Record<AffiliateCategoryIcon, LucideIcon> = {
  LayoutGrid,
  Smartphone,
  Laptop,
  Shirt,
  Home,
  Tv,
  Sparkles,
  ShoppingBasket,
  HeartPulse,
  Dumbbell,
  Baby,
  BookOpen,
  Car,
  Watch,
  Gamepad2,
};

interface AffiliateShoppingCategoriesBarProps {
  selectedSlug: string;
  onSelectCategory: (slug: string) => void;
}

export function AffiliateShoppingCategoriesBar({
  selectedSlug,
  onSelectCategory,
}: AffiliateShoppingCategoriesBarProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStateRef = useRef({ active: false, startX: 0, scrollLeft: 0, moved: false });

  function handleMouseDown(e: MouseEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!el) return;
    dragStateRef.current = {
      active: true,
      startX: e.pageX - el.offsetLeft,
      scrollLeft: el.scrollLeft,
      moved: false,
    };
    setIsDragging(true);
  }

  function handleMouseMove(e: MouseEvent<HTMLDivElement>) {
    const el = scrollRef.current;
    if (!el || !dragStateRef.current.active) return;
    const x = e.pageX - el.offsetLeft;
    const delta = x - dragStateRef.current.startX;
    if (Math.abs(delta) > 5) {
      dragStateRef.current.moved = true;
    }
    if (dragStateRef.current.moved) {
      e.preventDefault();
      el.scrollLeft = dragStateRef.current.scrollLeft - delta;
    }
  }

  function handleMouseUpOrLeave() {
    dragStateRef.current.active = false;
    setIsDragging(false);
  }

  function handleCategoryClick(slug: string, e: MouseEvent<HTMLButtonElement>) {
    if (dragStateRef.current.moved) {
      e.preventDefault();
      dragStateRef.current.moved = false;
      return;
    }
    onSelectCategory(slug);
    e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  }

  return (
    <div
      className="sticky top-14 sm:top-16 z-20 bg-white/95 backdrop-blur-md border-b border-[#EFE6DD]"
      aria-label="Shopping categories"
    >
      <div className="max-w-7xl mx-auto">
        <div
          ref={scrollRef}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUpOrLeave}
          onMouseLeave={handleMouseUpOrLeave}
          className={`flex items-center gap-3 overflow-x-auto no-scrollbar px-4 py-2.5 scroll-smooth select-none ${
            isDragging ? 'cursor-grabbing' : 'cursor-grab'
          }`}
        >
          {AFFILIATE_CATEGORIES.map((cat) => {
            const Icon = ICON_MAP[cat.icon];
            const isActive = selectedSlug === cat.slug;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={(e) => handleCategoryClick(cat.slug, e)}
                aria-pressed={isActive}
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-2 text-xs sm:text-sm whitespace-nowrap shrink-0 min-h-[38px] transition-all duration-150 cursor-pointer ${
                  isActive
                    ? 'bg-brand-gradient text-white font-semibold shadow-sm border border-transparent hover:scale-[1.03]'
                    : 'bg-[#F3F4F6] text-[#374151] font-medium border border-[#E5E7EB] hover:bg-[#E5E7EB] hover:scale-[1.03]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
