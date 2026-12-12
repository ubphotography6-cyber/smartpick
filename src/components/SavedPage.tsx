import { ArrowLeft, Bookmark, LogIn } from 'lucide-react';
import type { User } from 'firebase/auth';
import type { Product } from '../types/deal';
import { ProductCard } from './ProductCard';
import { ProductSkeletonGrid } from './ProductSkeleton';

interface SavedPageProps {
  user: User | null;
  loading: boolean;
  products: Product[];
  savedIds: string[];
  onSignIn: () => void;
  onBrowseDeals: () => void;
  onToggleSave: (productId: string) => void;
  onBuyClick: (productId: string) => void;
  onShare: (product: Product) => void;
  onOpenDeal: (productId: string) => void;
}

export function SavedPage({
  user,
  loading,
  products,
  savedIds,
  onSignIn,
  onBrowseDeals,
  onToggleSave,
  onBuyClick,
  onShare,
  onOpenDeal,
}: SavedPageProps) {
  const savedProducts = products.filter((p) => savedIds.includes(p.id));

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
      <div className="flex items-center justify-between gap-4 border-b border-[#EFE6DD] pb-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1F1F]">Saved Deals</h1>
          <p className="text-sm text-[#6B625B] mt-1">
            {user ? 'Your personal shortlist of Temu finds.' : 'Sign in with Google to view your saved deals.'}
          </p>
        </div>
        <button
          type="button"
          onClick={onBrowseDeals}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#E53E00] hover:underline whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
        >
          <ArrowLeft className="w-4 h-4" />
          Browse Deals
        </button>
      </div>

      {!user ? (
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm p-8 sm:p-12 text-center max-w-lg mx-auto space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FFF1EB] text-[#E53E00] flex items-center justify-center mx-auto">
            <Bookmark className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#1F1F1F]">Sign in to save & sync deals</h2>
          <p className="text-sm text-[#6B625B] leading-relaxed">
            Browsing and buying never require an account. Sign in with Google only when you want to keep a personal wishlist across devices.
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold min-h-[44px] shadow-sm cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            Sign In with Google
          </button>
        </div>
      ) : loading ? (
        <ProductSkeletonGrid count={4} />
      ) : savedProducts.length === 0 ? (
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm p-8 sm:p-12 text-center max-w-lg mx-auto space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FFF1EB] text-[#E53E00] flex items-center justify-center mx-auto">
            <Bookmark className="w-6 h-6" />
          </div>
          <h2 className="font-display text-xl font-bold text-[#1F1F1F]">No saved deals yet</h2>
          <p className="text-sm text-[#6B625B] leading-relaxed">
            Tap the heart icon on any deal card to save it here for quick access later.
          </p>
          <button
            type="button"
            onClick={onBrowseDeals}
            className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold min-h-[44px] shadow-sm cursor-pointer"
          >
            Browse Deals
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
          {savedProducts.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              isSaved={true}
              onToggleSave={onToggleSave}
              onBuyClick={onBuyClick}
              onShare={onShare}
              onOpenDeal={onOpenDeal}
            />
          ))}
        </div>
      )}
    </section>
  );
}
