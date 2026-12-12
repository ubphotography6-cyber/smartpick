import { useState, type ChangeEvent, type FormEvent } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  ImagePlus,
  Loader2,
  MousePointerClick,
  Package,
  Pencil,
  Plus,
  Share2,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  autoFillFromTemuLink,
  createBanner,
  createProduct,
  deleteBanner,
  deleteProduct,
  destroyCloudinaryImage,
  seedDefaultBanners,
  seedInitialProductsIfNeeded,
  updateBanner,
  updateProduct,
  uploadProductImageFile,
} from '../lib/dealsService';
import { formatBytesCompact } from '../lib/imageOptimizer';
import {
  AFFILIATE_CATEGORIES,
  calculateDiscountPercent,
  formatBHD,
  normalizeCategorySlug,
  validateBannerInput,
  validateProductInput,
  type Banner,
  type Product,
} from '../types/deal';

interface AdminPanelProps {
  products: Product[];
  banners: Banner[];
  onRefresh: () => Promise<void>;
  onRefreshBanners: () => Promise<void>;
  onShareProduct: (product: Product) => void;
  firebaseConnected: boolean;
}

const CATEGORY_OPTIONS = AFFILIATE_CATEGORIES.filter((c) => c.slug !== 'all');

export function AdminPanel({
  products,
  banners,
  onRefresh,
  onRefreshBanners,
  onShareProduct,
  firebaseConnected,
}: AdminPanelProps) {
  const [activeTab, setActiveTab] = useState<'deals' | 'banners'>('deals');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [temuLink, setTemuLink] = useState('');
  const [title, setTitle] = useState('');
  const [image, setImage] = useState('');
  const [originalPrice, setOriginalPrice] = useState('');
  const [offerPrice, setOfferPrice] = useState('');
  const [category, setCategory] = useState<string>(CATEGORY_OPTIONS[0].slug);
  const [description, setDescription] = useState('');

  const [autoFilledFields, setAutoFilledFields] = useState<Record<string, boolean>>({});
  const [autoFillLoading, setAutoFillLoading] = useState(false);
  const [autoFillError, setAutoFillError] = useState('');
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageUploadSummary, setImageUploadSummary] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [statusMessage, setStatusMessage] = useState('');
  const [formError, setFormError] = useState('');

  // Banner Poster manager state
  const [editingBannerId, setEditingBannerId] = useState<string | null>(null);
  const [bannerImage, setBannerImage] = useState('');
  const [bannerTitle, setBannerTitle] = useState('');
  const [bannerSubtitle, setBannerSubtitle] = useState('');
  const [bannerLinkUrl, setBannerLinkUrl] = useState('');
  const [bannerOrder, setBannerOrder] = useState('0');
  const [uploadingBannerImg, setUploadingBannerImg] = useState(false);
  const [bannerUploadSummary, setBannerUploadSummary] = useState('');
  const [bannerSubmitting, setBannerSubmitting] = useState(false);
  const [bannerSeeding, setBannerSeeding] = useState(false);
  const [bannerStatus, setBannerStatus] = useState('');
  const [bannerError, setBannerError] = useState('');

  const totalClicks = products.reduce((acc, item) => acc + (item.clicks || 0), 0);
  const avgDiscount =
    products.length > 0
      ? Math.round(products.reduce((acc, item) => acc + (item.discount_percent || 0), 0) / products.length)
      : 0;

  const parsedOrig = Number.parseFloat(originalPrice);
  const parsedOffer = Number.parseFloat(offerPrice);
  const previewDiscount = calculateDiscountPercent(parsedOrig, parsedOffer);

  function resetForm() {
    setEditingId(null);
    setTemuLink('');
    setTitle('');
    setImage('');
    setOriginalPrice('');
    setOfferPrice('');
    setCategory(CATEGORY_OPTIONS[0].slug);
    setDescription('');
    setAutoFilledFields({});
    setAutoFillError('');
    setImageUploadSummary('');
    setFormError('');
  }

  function startEdit(product: Product) {
    setEditingId(product.id);
    setTemuLink(product.temu_link);
    setTitle(product.title);
    setImage(product.image);
    setOriginalPrice(String(product.original_price));
    setOfferPrice(String(product.offer_price));
    setCategory(normalizeCategorySlug(product.category) || CATEGORY_OPTIONS[0].slug);
    setDescription(product.description || '');
    setAutoFilledFields({});
    setAutoFillError('');
    setImageUploadSummary('');
    setFormError('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleAutoFill() {
    const trimmed = temuLink.trim();
    if (!/^https?:\/\//i.test(trimmed)) {
      setAutoFillError('Paste a valid Temu link starting with https:// first.');
      return;
    }

    setAutoFillLoading(true);
    setAutoFillError('');
    setStatusMessage('');

    try {
      const result = await autoFillFromTemuLink(trimmed);
      const nextFilled: Record<string, boolean> = {};

      if (result.title) {
        setTitle(result.title);
        nextFilled.title = true;
      }
      if (result.image) {
        setImage(result.image);
        nextFilled.image = true;
      }
      if (result.original_price !== null) {
        setOriginalPrice(String(result.original_price));
        nextFilled.original_price = true;
      }
      if (result.offer_price !== null) {
        setOfferPrice(String(result.offer_price));
        nextFilled.offer_price = true;
      }

      setAutoFilledFields(nextFilled);
      if (Object.keys(nextFilled).length === 0) {
        setAutoFillError('Could not fetch, please fill manually');
      } else {
        setStatusMessage('Auto-filled details ready for review. All fields remain editable.');
      }
    } catch {
      setAutoFillError('Could not fetch, please fill manually');
    } finally {
      setAutoFillLoading(false);
    }
  }

  async function handleFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImage(true);
    setImageUploadSummary('');
    setFormError('');
    try {
      const uploaded = await uploadProductImageFile(file, 'product');
      setImage(uploaded.url);
      setAutoFilledFields((prev) => ({ ...prev, image: false }));
      setImageUploadSummary(
        uploaded.wasCompressed
          ? `Optimized & uploaded to Cloudinary: ${formatBytesCompact(uploaded.originalBytes)} -> ${formatBytesCompact(uploaded.uploadedBytes)}`
          : `Uploaded to Cloudinary (${formatBytesCompact(uploaded.uploadedBytes)})`,
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploadingImage(false);
      e.target.value = '';
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setFormError('');
    setStatusMessage('');

    if (!firebaseConnected) {
      setFormError('Connect Firebase first before publishing products.');
      return;
    }

    const payload = {
      title: title.trim(),
      image: image.trim(),
      original_price: Number.parseFloat(originalPrice),
      offer_price: Number.parseFloat(offerPrice),
      temu_link: temuLink.trim(),
      category: category.trim(),
      description: description.trim(),
    };

    const errMsg = validateProductInput(payload);
    if (errMsg) {
      setFormError(errMsg);
      return;
    }

    setSubmitting(true);
    try {
      if (editingId) {
        const previousProduct = products.find((p) => p.id === editingId);
        await updateProduct(editingId, payload);
        if (
          previousProduct?.image &&
          previousProduct.image !== payload.image &&
          !isImageUsedElsewhere(previousProduct.image, editingId, undefined)
        ) {
          void destroyCloudinaryImage(previousProduct.image);
        }
        setStatusMessage('Deal updated successfully.');
      } else {
        await createProduct(payload);
        setStatusMessage('Deal published to storefront.');
      }
      resetForm();
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save deal.');
    } finally {
      setSubmitting(false);
    }
  }

  function isImageUsedElsewhere(imageUrl: string, excludeProductId?: string, excludeBannerId?: string): boolean {
    const trimmed = imageUrl.trim();
    if (!trimmed) return false;
    const usedInProducts = products.some((p) => p.id !== excludeProductId && p.image.trim() === trimmed);
    const usedInBanners = banners.some((b) => b.id !== excludeBannerId && b.image.trim() === trimmed);
    return usedInProducts || usedInBanners;
  }

  async function handleDelete(item: Product) {
    setFormError('');
    setStatusMessage('');
    try {
      const reusedElsewhere = isImageUsedElsewhere(item.image, item.id, undefined);
      const cloudResult = await deleteProduct(item.id, item.image, reusedElsewhere);
      if (editingId === item.id) resetForm();

      if (cloudResult.deleted) {
        setStatusMessage('Deal and its Cloudinary photo were deleted.');
      } else if (cloudResult.missingCredentials) {
        setStatusMessage(
          'Deal removed from catalog. Set CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in .env to also delete the photo from Cloudinary.',
        );
      } else {
        setStatusMessage('Deal removed.');
      }
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not delete deal.');
    }
  }

  async function handleSeedSamples() {
    setSeeding(true);
    setFormError('');
    try {
      await seedInitialProductsIfNeeded(true);
      setStatusMessage('3 sample deals added.');
      await onRefresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not add sample deals.');
    } finally {
      setSeeding(false);
    }
  }

  function resetBannerForm() {
    setEditingBannerId(null);
    setBannerImage('');
    setBannerTitle('');
    setBannerSubtitle('');
    setBannerLinkUrl('');
    setBannerOrder(String(banners.length));
    setBannerUploadSummary('');
    setBannerError('');
  }

  function startEditBanner(b: Banner) {
    setEditingBannerId(b.id);
    setBannerImage(b.image);
    setBannerTitle(b.title || '');
    setBannerSubtitle(b.subtitle || '');
    setBannerLinkUrl(b.link_url || '');
    setBannerOrder(String(b.order ?? 0));
    setBannerUploadSummary('');
    setBannerError('');
    setBannerStatus('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function handleBannerFileUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingBannerImg(true);
    setBannerUploadSummary('');
    setBannerError('');
    try {
      const uploaded = await uploadProductImageFile(file, 'banner');
      setBannerImage(uploaded.url);
      setBannerUploadSummary(
        uploaded.wasCompressed
          ? `Optimized & uploaded to Cloudinary: ${formatBytesCompact(uploaded.originalBytes)} -> ${formatBytesCompact(uploaded.uploadedBytes)}`
          : `Uploaded to Cloudinary (${formatBytesCompact(uploaded.uploadedBytes)})`,
      );
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Banner image upload failed.');
    } finally {
      setUploadingBannerImg(false);
      e.target.value = '';
    }
  }

  async function handleBannerSubmit(e: FormEvent) {
    e.preventDefault();
    setBannerError('');
    setBannerStatus('');

    if (!firebaseConnected) {
      setBannerError('Connect Firebase first before publishing banner posters.');
      return;
    }

    const parsedOrder = Number.parseInt(bannerOrder, 10);
    const payload = {
      image: bannerImage.trim(),
      title: bannerTitle.trim(),
      subtitle: bannerSubtitle.trim(),
      link_url: bannerLinkUrl.trim(),
      order: Number.isNaN(parsedOrder) ? banners.length : parsedOrder,
    };

    const errMsg = validateBannerInput(payload);
    if (errMsg) {
      setBannerError(errMsg);
      return;
    }

    setBannerSubmitting(true);
    try {
      if (editingBannerId) {
        const previousBanner = banners.find((b) => b.id === editingBannerId);
        await updateBanner(editingBannerId, payload);
        if (
          previousBanner?.image &&
          previousBanner.image !== payload.image &&
          !isImageUsedElsewhere(previousBanner.image, undefined, editingBannerId)
        ) {
          void destroyCloudinaryImage(previousBanner.image);
        }
        setBannerStatus('Banner poster updated.');
      } else {
        await createBanner(payload);
        setBannerStatus('Banner poster added to home carousel.');
      }
      resetBannerForm();
      await onRefreshBanners();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Failed to save banner poster.');
    } finally {
      setBannerSubmitting(false);
    }
  }

  async function handleDeleteBanner(banner: Banner) {
    setBannerError('');
    setBannerStatus('');
    try {
      const reusedElsewhere = isImageUsedElsewhere(banner.image, undefined, banner.id);
      const cloudResult = await deleteBanner(banner.id, banner.image, reusedElsewhere);
      if (editingBannerId === banner.id) resetBannerForm();

      if (cloudResult.deleted) {
        setBannerStatus('Banner poster and its Cloudinary photo were deleted.');
      } else if (cloudResult.missingCredentials) {
        setBannerStatus(
          'Banner poster removed. Set CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in .env to also delete the photo from Cloudinary.',
        );
      } else {
        setBannerStatus('Banner poster removed.');
      }
      await onRefreshBanners();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not delete banner poster.');
    }
  }

  async function handleSeedDefaultBanners() {
    setBannerSeeding(true);
    setBannerError('');
    try {
      await seedDefaultBanners();
      setBannerStatus('2 default horizontal posters added.');
      await onRefreshBanners();
    } catch (err) {
      setBannerError(err instanceof Error ? err.message : 'Could not add default posters.');
    } finally {
      setBannerSeeding(false);
    }
  }

  function fieldHighlightClass(key: string) {
    return autoFilledFields[key]
      ? 'border-[#FF7A00] ring-2 ring-[#FF7A00]/25 bg-[#FFF9F4]'
      : 'border-[#E5DDD5] bg-white';
  }

  return (
    <section className="max-w-7xl mx-auto px-4 sm:px-6 py-8 space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#EFE6DD] pb-5">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1F1F1F]">Admin Panel</h1>
          <p className="text-sm text-[#6B625B] mt-1">
            Publish Temu affiliate deals, manage auto-flipping banner posters, and track clicks.
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="inline-flex items-center p-1 bg-white rounded-xl border border-[#EFE6DD]">
            <button
              type="button"
              onClick={() => setActiveTab('deals')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                activeTab === 'deals'
                  ? 'bg-brand-gradient text-white shadow-sm'
                  : 'text-[#4A443F] hover:text-[#1F1F1F]'
              }`}
            >
              Deals ({products.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('banners')}
              className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-semibold cursor-pointer transition-colors ${
                activeTab === 'banners'
                  ? 'bg-brand-gradient text-white shadow-sm'
                  : 'text-[#4A443F] hover:text-[#1F1F1F]'
              }`}
            >
              Banner Posters ({banners.length})
            </button>
          </div>

          {activeTab === 'deals' && products.length === 0 && firebaseConnected && (
            <button
              type="button"
              disabled={seeding}
              onClick={handleSeedSamples}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#E5DDD5] hover:border-[#FF7A00] text-sm font-semibold text-[#1F1F1F] inline-flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              {seeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              Seed 3 Sample Deals
            </button>
          )}

          {activeTab === 'banners' && banners.length === 0 && firebaseConnected && (
            <button
              type="button"
              disabled={bannerSeeding}
              onClick={handleSeedDefaultBanners}
              className="px-4 py-2.5 rounded-xl bg-white border border-[#E5DDD5] hover:border-[#FF7A00] text-sm font-semibold text-[#1F1F1F] inline-flex items-center gap-2 cursor-pointer min-h-[44px]"
            >
              {bannerSeeding ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImagePlus className="w-4 h-4" />}
              Seed Default Posters
            </button>
          )}
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-3 gap-3 sm:gap-5">
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] p-4 sm:p-5 shadow-sm">
          <p className="text-xs font-medium text-[#7A6F67]">Total Products</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-[#1F1F1F] tabular-nums mt-1">
            {products.length}
          </p>
        </div>
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] p-4 sm:p-5 shadow-sm">
          <p className="text-xs font-medium text-[#7A6F67]">Total Clicks</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-[#E53E00] tabular-nums mt-1">
            {totalClicks}
          </p>
        </div>
        <div className="bg-white rounded-[16px] border border-[#EFE6DD] p-4 sm:p-5 shadow-sm">
          <p className="text-xs font-medium text-[#7A6F67]">Avg. Discount</p>
          <p className="font-mono text-2xl sm:text-3xl font-bold text-[#1F1F1F] tabular-nums mt-1">
            {avgDiscount}%
          </p>
        </div>
      </div>

      {activeTab === 'banners' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Add / Edit Banner Poster Form */}
          <form
            onSubmit={handleBannerSubmit}
            className="lg:col-span-5 bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm p-5 sm:p-6 space-y-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#1F1F1F]">
                {editingBannerId ? 'Edit Banner Poster' : 'Add Banner Poster'}
              </h2>
              {editingBannerId && (
                <button
                  type="button"
                  onClick={resetBannerForm}
                  className="text-xs font-semibold text-[#6B625B] hover:text-[#1F1F1F] cursor-pointer"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <p className="text-xs text-[#6B625B]">
              Add as many horizontal posters (16:9 recommended) as you like. They automatically flip on the home page on both mobile and desktop.
            </p>

            {/* Poster Image URL + Upload */}
            <div className="space-y-2">
              <label htmlFor="banner_image" className="block text-xs font-semibold text-[#4A443F]">
                Banner Poster Image <span className="text-[#E53E00]">*</span>
              </label>
              <div className="flex gap-2">
                <input
                  id="banner_image"
                  type="text"
                  required
                  value={bannerImage}
                  onChange={(e) => setBannerImage(e.target.value)}
                  placeholder="https://res.cloudinary.com/... or /src/assets/..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm focus:outline-none focus:border-[#FF7A00]"
                />
                <label className="px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] hover:border-[#FF7A00] bg-[#FAF6F2] text-xs font-semibold text-[#1F1F1F] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]">
                  {uploadingBannerImg ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>Upload</span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleBannerFileUpload}
                    className="hidden"
                    disabled={uploadingBannerImg}
                  />
                </label>
              </div>
              <p className="text-[11px] text-[#7A6F67]">
                If over 1 MB, auto-converted to sharp WebP under 1 MB without losing quality, stored in Cloudinary, and auto-deleted when removed.
              </p>
              {bannerUploadSummary && (
                <p className="text-[11px] font-medium text-[#1F6E43]">{bannerUploadSummary}</p>
              )}
              {bannerImage.trim() && (
                <div className="aspect-[16/7] w-full rounded-xl overflow-hidden border border-[#EFE6DD] bg-[#FAF6F2]">
                  <img
                    src={bannerImage.trim()}
                    alt="Banner preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <label htmlFor="banner_title" className="block text-xs font-semibold text-[#4A443F]">
                Poster Headline (optional)
              </label>
              <input
                id="banner_title"
                type="text"
                value={bannerTitle}
                onChange={(e) => setBannerTitle(e.target.value)}
                placeholder="Leave blank if poster image already includes text"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm focus:outline-none focus:border-[#FF7A00]"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="banner_subtitle" className="block text-xs font-semibold text-[#4A443F]">
                Poster Subtitle (optional)
              </label>
              <input
                id="banner_subtitle"
                type="text"
                value={bannerSubtitle}
                onChange={(e) => setBannerSubtitle(e.target.value)}
                placeholder="Up to 65% off trending finds"
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm focus:outline-none focus:border-[#FF7A00]"
              />
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1.5">
                <label htmlFor="banner_link" className="block text-xs font-semibold text-[#4A443F]">
                  Click Link (optional https://)
                </label>
                <input
                  id="banner_link"
                  type="url"
                  value={bannerLinkUrl}
                  onChange={(e) => setBannerLinkUrl(e.target.value)}
                  placeholder="https://temu.to/..."
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm focus:outline-none focus:border-[#FF7A00]"
                />
              </div>
              <div className="space-y-1.5">
                <label htmlFor="banner_order" className="block text-xs font-semibold text-[#4A443F]">
                  Order
                </label>
                <input
                  id="banner_order"
                  type="number"
                  min="0"
                  max="10000"
                  value={bannerOrder}
                  onChange={(e) => setBannerOrder(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF7A00]"
                />
              </div>
            </div>

            {bannerError && (
              <p className="text-xs font-medium text-[#C53030] bg-[#FFF5F5] border border-[#FED7D7] rounded-xl px-3.5 py-2.5">
                {bannerError}
              </p>
            )}

            {bannerStatus && (
              <p className="text-xs font-medium text-[#1F6E43] bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5 inline-flex items-center gap-1.5 w-full">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{bannerStatus}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={bannerSubmitting}
              className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              {bannerSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
              <span>{editingBannerId ? 'Save Banner Changes' : 'Add Banner Poster'}</span>
            </button>
          </form>

          {/* Published Banners List */}
          <div className="lg:col-span-7 bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm overflow-hidden">
            <div className="px-5 py-4 border-b border-[#EFE6DD] flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-[#1F1F1F]">
                Active Banner Posters ({banners.length})
              </h2>
            </div>

            {banners.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <ImagePlus className="w-8 h-8 text-[#9E8B7E] mx-auto" />
                <p className="text-sm text-[#6B625B]">
                  No custom posters added yet (home page currently shows default preview posters). Add one on the left!
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-[#EFE6DD]">
                {banners.map((b) => (
                  <li key={b.id} className="p-4 sm:p-5 flex items-center gap-4 hover:bg-[#FFFBF7] transition-colors">
                    <img
                      src={b.image}
                      alt={b.title || 'Banner poster'}
                      referrerPolicy="no-referrer"
                      className="w-28 aspect-[16/9] rounded-xl object-cover bg-[#FAF6F2] shrink-0 border border-[#EFE6DD]"
                    />
                    <div className="flex-1 min-w-0 space-y-1">
                      <h3 className="text-sm font-semibold text-[#1F1F1F] truncate">
                        {b.title || 'Image Poster'}
                      </h3>
                      <div className="flex items-center gap-2 text-xs text-[#6B625B]">
                        <span className="font-mono tabular-nums">Order #{b.order}</span>
                        {b.link_url && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate text-[#E53E00]">Linked</span>
                          </>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEditBanner(b)}
                        title="Edit banner"
                        className="p-2.5 rounded-xl border border-[#EFE6DD] hover:border-[#FF7A00] text-[#4A443F] min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                      >
                        <Pencil className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteBanner(b)}
                        title="Delete banner"
                        className="p-2.5 rounded-xl border border-[#EFE6DD] hover:border-[#E53E00] hover:text-[#E53E00] text-[#4A443F] min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Add / Edit Form */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm p-5 sm:p-6 space-y-5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#1F1F1F]">
              {editingId ? 'Edit Deal' : 'Add New Deal'}
            </h2>
            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                className="text-xs font-semibold text-[#6B625B] hover:text-[#1F1F1F] cursor-pointer"
              >
                Cancel Edit
              </button>
            )}
          </div>

          {/* Affiliate Link + Auto Fill */}
          <div className="space-y-2">
            <label htmlFor="temu_link" className="block text-xs font-semibold text-[#4A443F]">
              Temu Affiliate Link <span className="text-[#E53E00]">*</span>
            </label>
            <div className="flex gap-2">
              <input
                id="temu_link"
                type="url"
                required
                value={temuLink}
                onChange={(e) => setTemuLink(e.target.value)}
                placeholder="https://temu.to/m/..."
                className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] text-sm focus:outline-none focus:border-[#FF7A00]"
              />
              <button
                type="button"
                onClick={handleAutoFill}
                disabled={autoFillLoading || !temuLink.trim()}
                className="px-4 py-2.5 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 min-h-[44px]"
              >
                {autoFillLoading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Fetching...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Auto Fill</span>
                  </>
                )}
              </button>
            </div>
            <p className="text-[11px] text-[#7A6F67]">
              Original affiliate link is preserved unchanged for commission tracking.
            </p>
            {autoFillError && (
              <p className="text-xs font-medium text-[#C53030] bg-[#FFF5F5] border border-[#FED7D7] rounded-lg px-3 py-2">
                {autoFillError}
              </p>
            )}
          </div>

          {/* Title */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="deal_title" className="block text-xs font-semibold text-[#4A443F]">
                Product Title <span className="text-[#E53E00]">*</span>
              </label>
              {autoFilledFields.title && (
                <span className="text-[11px] font-medium text-[#E53E00]">Auto-filled · Verify</span>
              )}
            </div>
            <input
              id="deal_title"
              type="text"
              required
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setAutoFilledFields((prev) => ({ ...prev, title: false }));
              }}
              placeholder="Wireless ANC Earbuds with Charging Case"
              className={`w-full px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:border-[#FF7A00] ${fieldHighlightClass('title')}`}
            />
          </div>

          {/* Image URL + Device Upload + Preview */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="deal_image" className="block text-xs font-semibold text-[#4A443F]">
                Product Image URL <span className="text-[#E53E00]">*</span>
              </label>
              {autoFilledFields.image && (
                <span className="text-[11px] font-medium text-[#E53E00]">Auto-filled · Verify</span>
              )}
            </div>
            <div className="flex gap-2">
              <input
                id="deal_image"
                type="text"
                required
                value={image}
                onChange={(e) => {
                  setImage(e.target.value);
                  setAutoFilledFields((prev) => ({ ...prev, image: false }));
                }}
                placeholder="https://res.cloudinary.com/... or /src/assets/..."
                className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-sm focus:outline-none focus:border-[#FF7A00] ${fieldHighlightClass('image')}`}
              />
              <label className="px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] hover:border-[#FF7A00] bg-[#FAF6F2] text-xs font-semibold text-[#1F1F1F] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer min-h-[44px]">
                {uploadingImage ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
                <span>Upload</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleFileUpload}
                  className="hidden"
                  disabled={uploadingImage}
                />
              </label>
            </div>
            <p className="text-[11px] text-[#7A6F67]">
              Auto-compressed to &le; 90 KB WebP for sharp quality, stored in Cloudinary, and auto-deleted when removed.
            </p>
            {imageUploadSummary && (
              <p className="text-[11px] font-medium text-[#1F6E43]">{imageUploadSummary}</p>
            )}

            {image.trim() && (
              <div className="aspect-[4/3] w-40 rounded-xl overflow-hidden border border-[#EFE6DD] bg-[#FAF6F2]">
                <img
                  src={image.trim()}
                  alt="Preview"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
          </div>

          {/* Prices + Auto Offer Badge */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="orig_price" className="block text-xs font-semibold text-[#4A443F]">
                  Original Price (BHD) <span className="text-[#E53E00]">*</span>
                </label>
                {autoFilledFields.original_price && (
                  <span className="text-[11px] font-medium text-[#E53E00]">Auto</span>
                )}
              </div>
              <input
                id="orig_price"
                type="number"
                step="0.001"
                min="0.001"
                required
                value={originalPrice}
                onChange={(e) => {
                  setOriginalPrice(e.target.value);
                  setAutoFilledFields((prev) => ({ ...prev, original_price: false }));
                }}
                placeholder="14.900"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF7A00] ${fieldHighlightClass('original_price')}`}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="offer_price" className="block text-xs font-semibold text-[#4A443F]">
                  Offer Price (BHD) <span className="text-[#E53E00]">*</span>
                </label>
                {autoFilledFields.offer_price && (
                  <span className="text-[11px] font-medium text-[#E53E00]">Auto</span>
                )}
              </div>
              <input
                id="offer_price"
                type="number"
                step="0.001"
                min="0.001"
                required
                value={offerPrice}
                onChange={(e) => {
                  setOfferPrice(e.target.value);
                  setAutoFilledFields((prev) => ({ ...prev, offer_price: false }));
                }}
                placeholder="5.490"
                className={`w-full px-3.5 py-2.5 rounded-xl border text-sm font-mono tabular-nums focus:outline-none focus:border-[#FF7A00] ${fieldHighlightClass('offer_price')}`}
              />
            </div>
          </div>

          {Number.isFinite(parsedOrig) && Number.isFinite(parsedOffer) && parsedOrig > 0 && (
            <div className="flex items-center justify-between rounded-xl bg-[#FFF7F0] border border-[#FFE1C9] px-3.5 py-2.5">
              <span className="text-xs font-medium text-[#6B625B]">Auto Offer Badge</span>
              <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-brand-gradient text-white text-xs font-bold font-mono tabular-nums shadow-sm">
                {previewDiscount}% OFF
              </span>
            </div>
          )}

          {/* Category + Description */}
          <div className="space-y-1.5">
            <label htmlFor="deal_category" className="block text-xs font-semibold text-[#4A443F]">
              Category
            </label>
            <select
              id="deal_category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm focus:outline-none focus:border-[#FF7A00]"
            >
              {CATEGORY_OPTIONS.map((cat) => (
                <option key={cat.id} value={cat.slug}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="deal_desc" className="block text-xs font-semibold text-[#4A443F]">
              Description
            </label>
            <textarea
              id="deal_desc"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Short notes on why this deal stands out..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-[#E5DDD5] bg-white text-sm focus:outline-none focus:border-[#FF7A00]"
            />
          </div>

          {formError && (
            <p className="text-xs font-medium text-[#C53030] bg-[#FFF5F5] border border-[#FED7D7] rounded-xl px-3.5 py-2.5">
              {formError}
            </p>
          )}

          {statusMessage && (
            <p className="text-xs font-medium text-[#1F6E43] bg-[#F0FDF4] border border-[#BBF7D0] rounded-xl px-3.5 py-2.5 inline-flex items-center gap-1.5 w-full">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{statusMessage}</span>
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Plus className="w-4 h-4" />}
            <span>{editingId ? 'Save Changes' : 'Publish Deal'}</span>
          </button>
        </form>

        {/* Product List */}
        <div className="lg:col-span-7 bg-white rounded-[16px] border border-[#EFE6DD] shadow-sm overflow-hidden">
          <div className="px-5 py-4 border-b border-[#EFE6DD] flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-[#1F1F1F]">Published Deals ({products.length})</h2>
          </div>

          {products.length === 0 ? (
            <div className="p-10 text-center space-y-3">
              <Package className="w-8 h-8 text-[#9E8B7E] mx-auto" />
              <p className="text-sm text-[#6B625B]">No deals published yet. Add your first deal on the left.</p>
            </div>
          ) : (
            <ul className="divide-y divide-[#EFE6DD]">
              {products.map((item) => (
                <li key={item.id} className="p-4 sm:p-5 flex items-center gap-4 hover:bg-[#FFFBF7] transition-colors">
                  <img
                    src={item.image}
                    alt={item.title}
                    referrerPolicy="no-referrer"
                    className="w-16 h-16 rounded-xl object-cover bg-[#FAF6F2] shrink-0 border border-[#EFE6DD]"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <h3 className="text-sm font-semibold text-[#1F1F1F] truncate">{item.title}</h3>
                    <div className="flex items-center gap-2.5 text-xs text-[#6B625B] flex-wrap">
                      <span className="font-mono font-bold text-[#E53E00] tabular-nums">
                        {formatBHD(item.offer_price)}
                      </span>
                      <span className="font-mono line-through text-[#8C827A] tabular-nums">
                        {formatBHD(item.original_price)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="px-1.5 py-0.5 rounded bg-[#FFF1EB] text-[#E53E00] font-bold font-mono tabular-nums">
                        {calculateDiscountPercent(item.original_price, item.offer_price) || item.discount_percent}% OFF
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1 font-mono tabular-nums text-[#1F1F1F]">
                        <MousePointerClick className="w-3.5 h-3.5 text-[#FF7A00]" />
                        {item.clicks} clicks
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onShareProduct(item)}
                      title="Share product link"
                      className="p-2.5 rounded-xl border border-[#EFE6DD] hover:border-[#FF7A00] text-[#E53E00] min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <a
                      href={/^https:\/\//i.test(item.temu_link) ? item.temu_link : '#'}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Open Temu link"
                      className="p-2.5 rounded-xl border border-[#EFE6DD] hover:border-[#FF7A00] text-[#4A443F] min-h-[40px] min-w-[40px] flex items-center justify-center"
                    >
                      <ExternalLink className="w-4 h-4" />
                    </a>
                    <button
                      type="button"
                      onClick={() => startEdit(item)}
                      title="Edit deal"
                      className="p-2.5 rounded-xl border border-[#EFE6DD] hover:border-[#FF7A00] text-[#4A443F] min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                    >
                      <Pencil className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(item)}
                      title="Delete deal"
                      className="p-2.5 rounded-xl border border-[#EFE6DD] hover:border-[#E53E00] hover:text-[#E53E00] text-[#4A443F] min-h-[40px] min-w-[40px] flex items-center justify-center cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      )}
    </section>
  );
}
