import { useState } from 'react';
import { ArrowLeft, Check, Copy, ExternalLink, Heart, Package, Share2 } from 'lucide-react';
import { calculateDiscountPercent, formatBHD, getCategoryDisplayName, type Product } from '../types/deal';
import { ProductCard } from './ProductCard';

interface DealDetailPageProps {
  product: Product | null;
  loading: boolean;
  relatedProducts: Product[];
  savedIds: string[];
  onBack: () => void;
  onToggleSave: (productId: string) => void;
  onBuyClick: (productId: string) => void;
  onShareProduct: (product: Product) => void;
  onOpenDeal: (productId: string) => void;
}

export function DealDetailPage({
  product,
  loading,
  relatedProducts,
  savedIds,
  onBack,
  onToggleSave,
  onBuyClick,
  onShareProduct,
  onOpenDeal,
}: DealDetailPageProps) {
  const [imgError, setImgError] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  if (loading) {
    return (
      <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8">
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] p-6 animate-pulse space-y-6">
          <div className="h-5 w-32 bg-[#FAF6F2] rounded" />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="aspect-[4/3] bg-[#FAF6F2] rounded-2xl" />
            <div className="space-y-4">
              <div className="h-4 w-24 bg-[#FAF6F2] rounded" />
              <div className="h-7 w-4/5 bg-[#FAF6F2] rounded" />
              <div className="h-9 w-40 bg-[#FAF6F2] rounded" />
              <div className="h-12 w-full bg-[#FAF6F2] rounded-xl" />
            </div>
          </div>
        </div>
      </section>
    );
  }

  if (!product) {
    return (
      <section className="max-w-3xl mx-auto px-4 sm:px-6 py-12 text-center">
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm p-8 sm:p-12 space-y-4">
          <Package className="w-10 h-10 text-[#9E8B7E] mx-auto" />
          <h1 className="font-display text-2xl font-bold text-[#1F1F1F]">Deal not found</h1>
          <p className="text-sm text-[#6B625B]">
            This product deal may have expired or been removed. Browse all active Bahrain deals below.
          </p>
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-gradient text-white text-sm font-semibold min-h-[44px] cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            Browse All Deals
          </button>
        </div>
      </section>
    );
  }

  const computedDiscount = calculateDiscountPercent(product.original_price, product.offer_price);
  const discount = computedDiscount > 0 ? computedDiscount : product.discount_percent;
  const savings = Math.max(0, product.original_price - product.offer_price);
  const isSaved = savedIds.includes(product.id);
  const safeHref = /^https:\/\//i.test(product.temu_link) ? product.temu_link : '#';
  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/deal/${encodeURIComponent(product.id)}` : '';

  async function handleCopyDirectLink() {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      onShareProduct(product!);
    }
  }

  return (
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8 space-y-8">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#E53E00] hover:underline cursor-pointer min-h-[40px]"
      >
        <ArrowLeft className="w-4 h-4" />
        Back to All Deals
      </button>

      <div className="bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm overflow-hidden">
        <div className="grid grid-cols-1 md:grid-cols-12">
          {/* Product Image */}
          <div className="md:col-span-6 relative aspect-[4/3] md:aspect-auto md:min-h-[380px] bg-[#FAF6F2]">
            {!imgError && product.image ? (
              <img
                src={product.image}
                alt={product.title}
                referrerPolicy="no-referrer"
                onError={() => setImgError(true)}
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 p-6 text-[#9E8B7E]">
                <Package className="w-10 h-10 opacity-70" />
                <span className="text-sm font-medium text-center">{product.title}</span>
              </div>
            )}

            {discount > 0 && (
              <span className="absolute top-3.5 left-3.5 bg-brand-gradient text-white text-xs sm:text-sm font-bold font-mono tabular-nums px-3 py-1.5 rounded-xl shadow-md">
                {discount}% OFF
              </span>
            )}
          </div>

          {/* Product Details */}
          <div className="md:col-span-6 p-5 sm:p-8 flex flex-col justify-between gap-6">
            <div className="space-y-4">
              {product.category && (
                <p className="text-xs font-semibold text-[#E53E00] tracking-wide uppercase">
                  {getCategoryDisplayName(product.category)}
                </p>
              )}

              <h1 className="font-display text-xl sm:text-2xl lg:text-3xl font-bold text-[#1F1F1F] leading-snug">
                {product.title}
              </h1>

              <div className="flex items-baseline gap-3 flex-wrap pt-1">
                <span className="text-2xl sm:text-3xl font-bold text-[#E53E00] font-mono tabular-nums">
                  {formatBHD(product.offer_price)}
                </span>
                {product.original_price > product.offer_price && (
                  <span className="text-base sm:text-lg text-[#8C827A] line-through font-mono tabular-nums">
                    {formatBHD(product.original_price)}
                  </span>
                )}
                {savings > 0 && (
                  <span className="px-2.5 py-1 rounded-lg bg-[#FFF1EB] text-[#E53E00] text-xs font-bold font-mono tabular-nums">
                    Save {formatBHD(savings)}
                  </span>
                )}
              </div>

              {product.description && (
                <p className="text-sm text-[#4A443F] leading-relaxed pt-1">{product.description}</p>
              )}
            </div>

            <div className="space-y-3 pt-2">
              <div className="flex items-center gap-2.5">
                <a
                  href={safeHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onBuyClick(product.id)}
                  className="flex-1 min-h-[48px] px-5 py-3 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm sm:text-base font-semibold inline-flex items-center justify-center gap-2 shadow-sm transition-all duration-150 active:scale-[0.99]"
                >
                  <span>Buy Now</span>
                  <ExternalLink className="w-4 h-4 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={() => onShareProduct(product)}
                  aria-label="Share product link"
                  title="Share product"
                  className="min-h-[48px] px-4 rounded-xl border border-[#EFE6DD] bg-[#FFF7F0] hover:border-[#FF7A00] text-[#E53E00] text-sm font-semibold inline-flex items-center gap-2 cursor-pointer transition-colors"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>

                <button
                  type="button"
                  onClick={() => onToggleSave(product.id)}
                  aria-label={isSaved ? 'Remove from saved deals' : 'Save deal'}
                  aria-pressed={isSaved}
                  className={`min-h-[48px] min-w-[48px] rounded-xl border flex items-center justify-center cursor-pointer transition-colors ${
                    isSaved
                      ? 'bg-[#E53E00] border-[#E53E00] text-white'
                      : 'bg-white border-[#EFE6DD] text-[#4A443F] hover:border-[#FF7A00] hover:text-[#E53E00]'
                  }`}
                >
                  <Heart className={`w-5 h-5 ${isSaved ? 'fill-current' : ''}`} />
                </button>
              </div>

              {/* Separate Product Share Link Box */}
              {shareUrl && (
                <div className="flex items-center gap-2 rounded-xl bg-[#FAF6F2] border border-[#EFE6DD] px-3 py-2">
                  <span className="text-xs font-mono text-[#6B625B] truncate flex-1">{shareUrl}</span>
                  <button
                    type="button"
                    onClick={handleCopyDirectLink}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-[#E5DDD5] hover:border-[#FF7A00] text-xs font-semibold text-[#1F1F1F] shrink-0 cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-[#1F6E43]" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" />
                        <span>Copy Link</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {relatedProducts.length > 0 && (
        <div className="space-y-4">
          <h2 className="font-display text-lg sm:text-xl font-bold text-[#1F1F1F]">More Bahrain Deals</h2>
          <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
            {relatedProducts.map((rel) => (
              <ProductCard
                key={rel.id}
                product={rel}
                isSaved={savedIds.includes(rel.id)}
                onToggleSave={onToggleSave}
                onBuyClick={onBuyClick}
                onShare={onShareProduct}
                onOpenDeal={onOpenDeal}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
