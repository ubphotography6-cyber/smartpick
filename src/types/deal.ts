export interface Product {
  id: string;
  title: string;
  image: string;
  original_price: number;
  offer_price: number;
  discount_percent: number;
  temu_link: string;
  category?: string;
  description?: string;
  clicks: number;
  created_at: string;
}

export interface Banner {
  id: string;
  image: string;
  title?: string;
  subtitle?: string;
  link_url?: string;
  order: number;
  created_at: string;
}

export interface UserProfile {
  uid: string;
  name: string;
  email: string;
  photo?: string;
  saved_products: string[];
}

export interface FirebaseConfigInput {
  apiKey: string;
  authDomain: string;
  projectId: string;
  storageBucket?: string;
  messagingSenderId?: string;
  appId: string;
  databaseId?: string;
  firestoreDatabaseId?: string;
}

export interface AutoFillResult {
  title: string;
  image: string;
  original_price: number | null;
  offer_price: number | null;
}

export type AffiliateCategoryIcon =
  | 'LayoutGrid'
  | 'Smartphone'
  | 'Laptop'
  | 'Shirt'
  | 'Home'
  | 'Tv'
  | 'Sparkles'
  | 'ShoppingBasket'
  | 'HeartPulse'
  | 'Dumbbell'
  | 'Baby'
  | 'BookOpen'
  | 'Car'
  | 'Watch'
  | 'Gamepad2';

export interface AffiliateCategory {
  id: string;
  name: string;
  icon: AffiliateCategoryIcon;
  slug: string;
}

export const AFFILIATE_CATEGORIES: AffiliateCategory[] = [
  { id: 'all', name: 'All Deals', icon: 'LayoutGrid', slug: 'all' },
  { id: 'mobiles', name: 'Mobiles & Tablets', icon: 'Smartphone', slug: 'mobiles' },
  { id: 'electronics', name: 'Electronics & Laptops', icon: 'Laptop', slug: 'electronics' },
  { id: 'fashion', name: 'Men & Women Fashion', icon: 'Shirt', slug: 'fashion' },
  { id: 'home_kitchen', name: 'Home & Kitchen', icon: 'Home', slug: 'home-kitchen' },
  { id: 'appliances', name: 'TV & Appliances', icon: 'Tv', slug: 'appliances' },
  { id: 'beauty', name: 'Beauty & Personal Care', icon: 'Sparkles', slug: 'beauty' },
  { id: 'grocery', name: 'Grocery & Essentials', icon: 'ShoppingBasket', slug: 'grocery' },
  { id: 'health', name: 'Health & Fitness', icon: 'HeartPulse', slug: 'health' },
  { id: 'sports', name: 'Sports & Outdoors', icon: 'Dumbbell', slug: 'sports' },
  { id: 'toys', name: 'Toys, Kids & Baby', icon: 'Baby', slug: 'toys-baby' },
  { id: 'books', name: 'Books & Stationery', icon: 'BookOpen', slug: 'books' },
  { id: 'automotive', name: 'Car & Motorbike', icon: 'Car', slug: 'automotive' },
  { id: 'watches', name: 'Watches & Accessories', icon: 'Watch', slug: 'watches' },
  { id: 'gaming', name: 'Gaming', icon: 'Gamepad2', slug: 'gaming' },
];

const LEGACY_CATEGORY_TO_SLUG: Record<string, string> = {
  'tech & audio': 'electronics',
  'home & desk': 'home-kitchen',
  kitchen: 'home-kitchen',
  lifestyle: 'home-kitchen',
  accessories: 'watches',
};

export function normalizeCategorySlug(rawCategory?: string): string {
  if (!rawCategory) return 'all';
  const normalized = rawCategory.trim().toLowerCase();
  if (LEGACY_CATEGORY_TO_SLUG[normalized]) {
    return LEGACY_CATEGORY_TO_SLUG[normalized];
  }
  const bySlugOrName = AFFILIATE_CATEGORIES.find(
    (c) => c.slug.toLowerCase() === normalized || c.name.toLowerCase() === normalized || c.id.toLowerCase() === normalized,
  );
  return bySlugOrName ? bySlugOrName.slug : normalized;
}

export function getCategoryDisplayName(rawCategory?: string): string {
  if (!rawCategory) return '';
  const slug = normalizeCategorySlug(rawCategory);
  const found = AFFILIATE_CATEGORIES.find((c) => c.slug === slug);
  return found ? found.name : rawCategory;
}

export function matchesCategorySlug(productCategory: string | undefined, selectedSlug: string): boolean {
  if (selectedSlug === 'all') return true;
  return normalizeCategorySlug(productCategory) === selectedSlug;
}

export const DEAL_CATEGORIES = AFFILIATE_CATEGORIES.map((c) => c.name);

export const MAX_SAVED_PRODUCTS = 100;
export const TITLE_MAX_LEN = 200;
export const IMAGE_MAX_LEN = 1500;
export const LINK_MAX_LEN = 1500;
export const CATEGORY_MAX_LEN = 60;
export const DESCRIPTION_MAX_LEN = 1000;
export const HTTPS_LINK_PATTERN = /^https:\/\/.+/;

export function calculateDiscountPercent(originalPrice: number, offerPrice: number): number {
  if (!Number.isFinite(originalPrice) || !Number.isFinite(offerPrice) || originalPrice <= 0) {
    return 0;
  }
  if (offerPrice >= originalPrice) return 0;
  const pct = Math.round(((originalPrice - offerPrice) / originalPrice) * 100);
  return Math.max(0, Math.min(100, pct));
}

export function formatBHD(amount: number): string {
  const safe = Number.isFinite(amount) && amount >= 0 ? amount : 0;
  return `BHD ${safe.toFixed(3)}`;
}

export function validateProductInput(input: {
  title: string;
  image: string;
  original_price: number;
  offer_price: number;
  temu_link: string;
  category?: string;
  description?: string;
}): string | null {
  const title = input.title.trim();
  const image = input.image.trim();
  const link = input.temu_link.trim();

  if (title.length < 2 || title.length > TITLE_MAX_LEN) {
    return `Title must be between 2 and ${TITLE_MAX_LEN} characters.`;
  }
  if (image.length < 5 || image.length > IMAGE_MAX_LEN) {
    return `Image URL must be between 5 and ${IMAGE_MAX_LEN} characters.`;
  }
  if (!Number.isFinite(input.original_price) || input.original_price <= 0 || input.original_price > 1000000) {
    return 'Original price must be a positive number.';
  }
  if (!Number.isFinite(input.offer_price) || input.offer_price <= 0) {
    return 'Offer price must be a positive number.';
  }
  if (input.offer_price > input.original_price) {
    return 'Offer price cannot exceed the original price.';
  }
  if (link.length < 10 || link.length > LINK_MAX_LEN || !HTTPS_LINK_PATTERN.test(link)) {
    return 'Temu affiliate link must be a valid https:// URL.';
  }
  if (input.category && input.category.trim().length > CATEGORY_MAX_LEN) {
    return `Category must be ${CATEGORY_MAX_LEN} characters or fewer.`;
  }
  if (input.description && input.description.trim().length > DESCRIPTION_MAX_LEN) {
    return `Description must be ${DESCRIPTION_MAX_LEN} characters or fewer.`;
  }
  return null;
}

export function validateBannerInput(input: {
  image: string;
  title?: string;
  subtitle?: string;
  link_url?: string;
  order: number;
}): string | null {
  const image = input.image.trim();
  const title = (input.title || '').trim();
  const subtitle = (input.subtitle || '').trim();
  const link = (input.link_url || '').trim();

  if (image.length < 5 || image.length > IMAGE_MAX_LEN) {
    return `Banner image URL must be between 5 and ${IMAGE_MAX_LEN} characters.`;
  }
  if (title.length > 120) {
    return 'Banner title must be 120 characters or fewer.';
  }
  if (subtitle.length > 200) {
    return 'Banner subtitle must be 200 characters or fewer.';
  }
  if (link.length > 0 && (!HTTPS_LINK_PATTERN.test(link) || link.length > LINK_MAX_LEN)) {
    return 'Banner destination link must start with https://.';
  }
  if (!Number.isInteger(input.order) || input.order < 0 || input.order > 10000) {
    return 'Display order must be a whole number from 0 to 10000.';
  }
  return null;
}
