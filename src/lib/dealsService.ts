import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { SAMPLE_BANNERS, SAMPLE_PRODUCTS } from '../data/sampleProducts';
import {
  getCloudinaryConfig,
  getFirebaseServices,
  handleFirestoreError,
  OperationType,
} from './firebase';
import { MAX_BANNER_IMAGE_BYTES, MAX_CLOUDINARY_IMAGE_BYTES, optimizeImageToMaxBytes } from './imageOptimizer';
import {
  calculateDiscountPercent,
  MAX_SAVED_PRODUCTS,
  validateBannerInput,
  validateProductInput,
  type AutoFillResult,
  type Banner,
  type Product,
} from '../types/deal';

function mapDocToProduct(id: string, data: Record<string, unknown>): Product {
  const createdRaw = data.created_at;
  let createdAt = new Date().toISOString();
  if (createdRaw instanceof Timestamp) {
    createdAt = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdAt = createdRaw;
  }

  return {
    id,
    title: String(data.title || ''),
    image: String(data.image || ''),
    original_price: Number(data.original_price || 0),
    offer_price: Number(data.offer_price || 0),
    discount_percent: Number(data.discount_percent || 0),
    temu_link: String(data.temu_link || ''),
    category: typeof data.category === 'string' ? data.category : 'Lifestyle',
    description: typeof data.description === 'string' ? data.description : '',
    clicks: Number(data.clicks || 0),
    created_at: createdAt,
  };
}

export function getFallbackSampleProducts(): Product[] {
  const now = new Date().toISOString();
  return SAMPLE_PRODUCTS.map((item) => ({ ...item, created_at: now }));
}

export async function fetchProducts(): Promise<{ products: Product[]; fromFirestore: boolean }> {
  const services = getFirebaseServices();
  if (!services) {
    return {
      products: getFallbackSampleProducts(),
      fromFirestore: false,
    };
  }

  const path = 'products';
  try {
    const q = query(collection(services.db, path), orderBy('created_at', 'desc'), limit(80));
    const snapshot = await getDocs(q);
    const items: Product[] = snapshot.docs.map((d) => mapDocToProduct(d.id, d.data()));
    return { products: items, fromFirestore: true };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchProductById(productId: string): Promise<Product | null> {
  const cleanId = decodeURIComponent(productId).trim();
  if (!cleanId) return null;

  const sampleMatch = getFallbackSampleProducts().find((p) => p.id === cleanId);
  const services = getFirebaseServices();
  if (!services) {
    return sampleMatch || null;
  }

  try {
    const snap = await getDoc(doc(services.db, 'products', cleanId));
    if (!snap.exists()) {
      return sampleMatch || null;
    }
    return mapDocToProduct(snap.id, snap.data());
  } catch {
    return sampleMatch || null;
  }
}

export async function seedInitialProductsIfNeeded(force = false): Promise<boolean> {
  const services = getFirebaseServices();
  if (!services) return false;

  const metaRef = doc(services.db, 'app_meta', 'seed');
  try {
    if (!force) {
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists() && metaSnap.data()?.seeded === true) {
        return false;
      }
    }
  } catch {
    // proceed carefully only if admin
  }

  try {
    const batch = writeBatch(services.db);
    for (const sample of SAMPLE_PRODUCTS) {
      const productRef = doc(services.db, 'products', sample.id);
      batch.set(productRef, {
        title: sample.title,
        image: sample.image,
        original_price: sample.original_price,
        offer_price: sample.offer_price,
        discount_percent: calculateDiscountPercent(sample.original_price, sample.offer_price),
        temu_link: sample.temu_link,
        category: sample.category || 'Lifestyle',
        description: sample.description || '',
        clicks: 0,
        created_at: serverTimestamp(),
      });
    }
    batch.set(metaRef, {
      seeded: true,
      seeded_at: serverTimestamp(),
    });
    await batch.commit();
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

export async function syncUserProfile(user: User): Promise<string[]> {
  const services = getFirebaseServices();
  if (!services) return [];

  const path = `users/${user.uid}`;
  const userRef = doc(services.db, 'users', user.uid);
  try {
    const snap = await getDoc(userRef);
    if (snap.exists()) {
      const data = snap.data();
      const saved = Array.isArray(data.saved_products)
        ? data.saved_products.filter((x): x is string => typeof x === 'string').slice(0, MAX_SAVED_PRODUCTS)
        : [];
      return saved;
    }

    await setDoc(userRef, {
      uid: user.uid,
      name: (user.displayName || user.email?.split('@')[0] || 'Shopper').slice(0, 120),
      email: (user.email || '').slice(0, 200),
      photo: (user.photoURL || '').slice(0, 1000),
      saved_products: [],
    });
    return [];
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function saveUserSavedProducts(uid: string, nextSavedIds: string[]): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;

  const bounded = Array.from(new Set(nextSavedIds)).slice(0, MAX_SAVED_PRODUCTS);
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(services.db, 'users', uid), {
      saved_products: bounded,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function trackProductClick(productId: string): Promise<void> {
  const services = getFirebaseServices();
  if (!services) return;
  try {
    await updateDoc(doc(services.db, 'products', productId), {
      clicks: increment(1),
    });
  } catch (err) {
    console.warn('Click increment skipped:', err);
  }
}

export interface ProductWriteInput {
  title: string;
  image: string;
  original_price: number;
  offer_price: number;
  temu_link: string;
  category?: string;
  description?: string;
}

export async function createProduct(input: ProductWriteInput): Promise<string> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  const validationError = validateProductInput(input);
  if (validationError) throw new Error(validationError);

  const productRef = doc(collection(services.db, 'products'));
  const path = `products/${productRef.id}`;
  try {
    await setDoc(productRef, {
      title: input.title.trim(),
      image: input.image.trim(),
      original_price: Number(input.original_price),
      offer_price: Number(input.offer_price),
      discount_percent: calculateDiscountPercent(input.original_price, input.offer_price),
      temu_link: input.temu_link.trim(),
      category: (input.category || 'Lifestyle').trim(),
      description: (input.description || '').trim(),
      clicks: 0,
      created_at: serverTimestamp(),
    });
    return productRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateProduct(productId: string, input: ProductWriteInput): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  const validationError = validateProductInput(input);
  if (validationError) throw new Error(validationError);

  const path = `products/${productId}`;
  try {
    await updateDoc(doc(services.db, 'products', productId), {
      title: input.title.trim(),
      image: input.image.trim(),
      original_price: Number(input.original_price),
      offer_price: Number(input.offer_price),
      discount_percent: calculateDiscountPercent(input.original_price, input.offer_price),
      temu_link: input.temu_link.trim(),
      category: (input.category || 'Lifestyle').trim(),
      description: (input.description || '').trim(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export interface CloudinaryDeleteResult {
  deleted: boolean;
  skipped?: boolean;
  missingCredentials?: boolean;
}

export async function destroyCloudinaryImage(imageUrl: string): Promise<CloudinaryDeleteResult> {
  const trimmed = (imageUrl || '').trim();
  if (!trimmed || !trimmed.includes('res.cloudinary.com')) {
    return { deleted: false, skipped: true };
  }

  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!services || !user) {
    return { deleted: false, skipped: true };
  }

  try {
    const idToken = await user.getIdToken();
    const res = await fetch('/api/cloudinary/destroy', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${idToken}`,
      },
      body: JSON.stringify({
        imageUrl: trimmed,
        projectId: services.projectId,
      }),
    });

    const data = (await res.json()) as {
      ok?: boolean;
      deleted?: boolean;
      skipped?: boolean;
      missingCredentials?: boolean;
    };

    if (!res.ok) {
      return { deleted: false };
    }
    return {
      deleted: Boolean(data.deleted),
      skipped: Boolean(data.skipped),
      missingCredentials: Boolean(data.missingCredentials),
    };
  } catch (err) {
    console.warn('Cloudinary delete skipped:', err);
    return { deleted: false };
  }
}

export async function deleteProduct(
  productId: string,
  imageUrl?: string,
  skipCloudinary = false,
): Promise<CloudinaryDeleteResult> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  const path = `products/${productId}`;
  try {
    await deleteDoc(doc(services.db, 'products', productId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }

  if (imageUrl && !skipCloudinary) {
    return await destroyCloudinaryImage(imageUrl);
  }
  return { deleted: false, skipped: true };
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read image file.'));
      }
    };
    reader.onerror = () => reject(new Error('Could not read image file.'));
    reader.readAsDataURL(file);
  });
}

export interface UploadedCloudinaryImage {
  url: string;
  originalBytes: number;
  uploadedBytes: number;
  wasCompressed: boolean;
}

export async function uploadProductImageFile(
  file: File,
  kind: 'product' | 'banner' = 'product',
): Promise<UploadedCloudinaryImage> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Source image must be smaller than 15 MB.');
  }

  const isBanner = kind === 'banner';
  const optimized = await optimizeImageToMaxBytes(file, {
    maxBytes: isBanner ? MAX_BANNER_IMAGE_BYTES : MAX_CLOUDINARY_IMAGE_BYTES,
    maxDimension: isBanner ? 1920 : 1080,
    highQuality: isBanner ? 0.94 : 0.9,
    preferredMinQuality: isBanner ? 0.76 : 0.62,
  });

  const { cloudName, uploadPreset } = getCloudinaryConfig();
  if (cloudName && uploadPreset) {
    const form = new FormData();
    form.append('file', optimized.file);
    form.append('upload_preset', uploadPreset);
    const res = await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`, {
      method: 'POST',
      body: form,
    });
    if (!res.ok) {
      throw new Error('Cloudinary upload failed. Check your cloud name and unsigned upload preset.');
    }
    const data = (await res.json()) as { secure_url?: string };
    if (!data.secure_url) {
      throw new Error('Cloudinary did not return an image URL.');
    }
    return {
      url: data.secure_url,
      originalBytes: optimized.originalBytes,
      uploadedBytes: optimized.compressedBytes,
      wasCompressed: optimized.wasCompressed,
    };
  }

  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!services || !user) {
    throw new Error('Admin sign-in and Cloudinary configuration are required to upload photos.');
  }

  const dataUrl = await readFileAsDataUrl(optimized.file);
  const idToken = await user.getIdToken();
  const res = await fetch('/api/cloudinary/upload', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      dataUrl,
      kind,
      projectId: services.projectId,
      cloudinaryCloudName: cloudName,
      cloudinaryUploadPreset: uploadPreset,
    }),
  });

  const data = (await res.json()) as { secure_url?: string; error?: string };
  if (!res.ok || !data.secure_url) {
    throw new Error(
      data.error ||
        'Configure Cloudinary (VITE_CLOUDINARY_CLOUD_NAME + VITE_CLOUDINARY_UPLOAD_PRESET or server API credentials) to upload photos.',
    );
  }
  return {
    url: data.secure_url,
    originalBytes: optimized.originalBytes,
    uploadedBytes: optimized.compressedBytes,
    wasCompressed: optimized.wasCompressed,
  };
}

export async function autoFillFromTemuLink(url: string): Promise<AutoFillResult> {
  const services = getFirebaseServices();
  const user = services?.auth.currentUser;
  if (!services || !user) {
    throw new Error('Admin sign-in is required to auto-fill.');
  }

  const idToken = await user.getIdToken();
  const { cloudName, uploadPreset } = getCloudinaryConfig();
  const response = await fetch('/api/fetchProductMeta', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      url: url.trim(),
      projectId: services.projectId,
      cloudinaryCloudName: cloudName,
      cloudinaryUploadPreset: uploadPreset,
    }),
  });

  const data = (await response.json()) as Partial<AutoFillResult> & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || 'Could not fetch, please fill manually');
  }

  return {
    title: data.title || '',
    image: data.image || '',
    original_price: typeof data.original_price === 'number' ? data.original_price : null,
    offer_price: typeof data.offer_price === 'number' ? data.offer_price : null,
  };
}

export function getFallbackSampleBanners(): Banner[] {
  const now = new Date().toISOString();
  return SAMPLE_BANNERS.map((b) => ({ ...b, created_at: now }));
}

function mapDocToBanner(id: string, data: Record<string, unknown>): Banner {
  const createdRaw = data.created_at;
  let createdAt = new Date().toISOString();
  if (createdRaw instanceof Timestamp) {
    createdAt = createdRaw.toDate().toISOString();
  } else if (typeof createdRaw === 'string') {
    createdAt = createdRaw;
  }

  return {
    id,
    image: String(data.image || ''),
    title: typeof data.title === 'string' ? data.title : '',
    subtitle: typeof data.subtitle === 'string' ? data.subtitle : '',
    link_url: typeof data.link_url === 'string' ? data.link_url : '',
    order: Number.isFinite(Number(data.order)) ? Number(data.order) : 0,
    created_at: createdAt,
  };
}

export async function fetchBanners(): Promise<Banner[]> {
  const services = getFirebaseServices();
  if (!services) {
    return getFallbackSampleBanners();
  }

  const path = 'banners';
  try {
    const q = query(collection(services.db, path), orderBy('order', 'asc'), limit(30));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => mapDocToBanner(d.id, d.data()));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export interface BannerWriteInput {
  image: string;
  title?: string;
  subtitle?: string;
  link_url?: string;
  order: number;
}

export async function createBanner(input: BannerWriteInput): Promise<string> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  const validationError = validateBannerInput(input);
  if (validationError) throw new Error(validationError);

  const bannerRef = doc(collection(services.db, 'banners'));
  const path = `banners/${bannerRef.id}`;
  try {
    await setDoc(bannerRef, {
      image: input.image.trim(),
      title: (input.title || '').trim(),
      subtitle: (input.subtitle || '').trim(),
      link_url: (input.link_url || '').trim(),
      order: Math.trunc(input.order),
      created_at: serverTimestamp(),
    });
    return bannerRef.id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateBanner(bannerId: string, input: BannerWriteInput): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  const validationError = validateBannerInput(input);
  if (validationError) throw new Error(validationError);

  const path = `banners/${bannerId}`;
  try {
    await updateDoc(doc(services.db, 'banners', bannerId), {
      image: input.image.trim(),
      title: (input.title || '').trim(),
      subtitle: (input.subtitle || '').trim(),
      link_url: (input.link_url || '').trim(),
      order: Math.trunc(input.order),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function deleteBanner(
  bannerId: string,
  imageUrl?: string,
  skipCloudinary = false,
): Promise<CloudinaryDeleteResult> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  const path = `banners/${bannerId}`;
  try {
    await deleteDoc(doc(services.db, 'banners', bannerId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, path);
  }

  if (imageUrl && !skipCloudinary) {
    return await destroyCloudinaryImage(imageUrl);
  }
  return { deleted: false, skipped: true };
}

export async function seedDefaultBanners(): Promise<void> {
  const services = getFirebaseServices();
  if (!services) throw new Error('Firebase is not connected yet.');

  try {
    const batch = writeBatch(services.db);
    for (const banner of SAMPLE_BANNERS) {
      const refDoc = doc(services.db, 'banners', banner.id);
      batch.set(refDoc, {
        image: banner.image,
        title: banner.title || '',
        subtitle: banner.subtitle || '',
        link_url: banner.link_url || '',
        order: banner.order,
        created_at: serverTimestamp(),
      });
    }
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'banners');
  }
}
