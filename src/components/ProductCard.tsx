import { useState } from 'react';
import { ExternalLink, Heart, Package, Share2 } from 'lucide-react';
import { calculateDiscountPercent, formatBHD, getCategoryDisplayName, type Product } from '../types/deal';

interface ProductCardProps {
  product: Product;
  isSaved: boolean;
  onToggleSave: (productId: string) => void;
  onBuyClick: (productId: string) => void;
  onShare: (product: Product) => void;
  onOpenDeal: (productId: string) => void;
}

export function ProductCard({
  product,
  isSaved,
  onToggleSave,
  onBuyClick,
  onShare,
  onOpenDeal,
}: ProductCardProps) {
  const [imgError, setImgError] = useState(false);

  const computedDiscount = calculateDiscountPercent(product.original_price, product.offer_price);
  const discount = computedDiscount > 0 ? computedDiscount : product.discount_percent;

  const hasValidHref = /^https:\/\//i.test(product.temu_link);
  const safeHref = hasValidHref ? product.temu_link : '#';

  return (
    <article className="group bg-white rounded-[16px] border border-[#EFE6DD] shadow-[0_2px_12px_rgba(31,31,31,0.05)] hover:shadow-[0_10px_24px_rgba(229,62,0,0.10)] hover:-translate-y-0.5 transition-all duration-200 flex flex-col overflow-hidden">
      {/* Product Media */}
      <div className="relative aspect-[4/3] bg-[#FAF6F2] overflow-hidden">
        <button
          type="button"
          onClick={() => onOpenDeal(product.id)}
          aria-label={`View ${product.title}`}
          className="w-full h-full block cursor-pointer text-left"
        >
          {!imgError && product.image ? (
            <img
              src={product.image}
              alt={product.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImgError(true)}
              className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-4 bg-gradient-to-br from-[#FFF1EB] to-[#FAF6F2] text-[#9E8B7E]">
              <Package className="w-8 h-8 opacity-70" />
              <span className="text-xs font-medium text-center line-clamp-2">{product.title}</span>
            </div>
          )}
        </button>

        {discount > 0 && (
          <span className="pointer-events-none absolute top-2.5 left-2.5 bg-brand-gradient text-white text-[11px] sm:text-xs font-bold font-mono tabular-nums px-2.5 py-1 rounded-lg shadow-sm">
            {discount}% OFF
          </span>
        )}

        <button
          type="button"
          onClick={() => onToggleSave(product.id)}
          aria-label={isSaved ? `Remove ${product.title} from saved deals` : `Save ${product.title}`}
          aria-pressed={isSaved}
          className={`absolute top-2 right-2 min-h-[40px] min-w-[40px] rounded-full flex items-center justify-center backdrop-blur-sm transition-transform duration-150 active:scale-95 cursor-pointer shadow-sm ${
            isSaved
              ? 'bg-[#E53E00] text-white'
              : 'bg-white/90 text-[#4A443F] hover:text-[#E53E00] hover:bg-white'
          }`}
        >
          <Heart className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} />
        </button>
      </div>

      {/* Product Details */}
      <div className="p-3 sm:p-4 flex-1 flex flex-col justify-between gap-3">
        <div className="space-y-1.5">
          {product.category && (
            <p className="text-[11px] font-medium text-[#7A6F67] tracking-wide uppercase truncate">
              {getCategoryDisplayName(product.category)}
            </p>
          )}
          <button
            type="button"
            onClick={() => onOpenDeal(product.id)}
            className="text-left w-full cursor-pointer"
          >
            <h3 className="text-[14px] sm:text-[15px] font-semibold text-[#1F1F1F] group-hover:text-[#E53E00] transition-colors leading-snug line-clamp-2 min-h-[2.4rem]">
              {product.title}
            </h3>
          </button>
        </div>

        <div className="space-y-2.5">
          <div className="flex items-baseline gap-x-2 gap-y-0.5 flex-wrap">
            <span className="text-[15px] sm:text-lg font-bold text-[#E53E00] font-mono tabular-nums">
              {formatBHD(product.offer_price)}
            </span>
            {product.original_price > product.offer_price && (
              <span className="text-[11px] sm:text-sm text-[#8C827A] line-through font-mono tabular-nums">
                {formatBHD(product.original_price)}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <a
              href={safeHref}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onBuyClick(product.id)}
              className="flex-1 min-h-[44px] px-3 sm:px-4 py-2.5 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 shadow-sm transition-all duration-150 active:scale-[0.98] whitespace-nowrap"
            >
              <span>Buy Now</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </a>

            <button
              type="button"
              onClick={() => onShare(product)}
              aria-label={`Share ${product.title}`}
              title="Share product link"
              className="min-h-[44px] min-w-[44px] rounded-xl border border-[#EFE6DD] bg-[#FFF7F0] hover:border-[#FF7A00] text-[#E53E00] flex items-center justify-center shrink-0 cursor-pointer transition-colors active:scale-95"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}
