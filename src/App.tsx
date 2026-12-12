import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import { Copy, ExternalLink, PlugZap, RefreshCw, Search, ShieldAlert } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AffiliateShoppingCategoriesBar } from './components/AffiliateShoppingCategoriesBar';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FirebaseSetupModal } from './components/FirebaseSetupModal';
import { HeroBannerCarousel } from './components/HeroBannerCarousel';
import { Navbar, type AppRoute } from './components/Navbar';
import { ProductCard } from './components/ProductCard';
import { ProductSkeletonGrid } from './components/ProductSkeleton';
import { PWAInstallPrompt } from './components/PWAInstallPrompt';
import { SavedPage } from './components/SavedPage';
import {
  fetchBanners,
  fetchProducts,
  getFallbackSampleBanners,
  getFallbackSampleProducts,
  saveUserSavedProducts,
  seedInitialProductsIfNeeded,
  syncUserProfile,
  trackProductClick,
} from './lib/dealsService';
import {
  getActiveFirebaseConfig,
  getAdminEmail,
  getFirebaseServices,
  googleProvider,
  isFirebaseConfigured,
} from './lib/firebase';
import { getCategoryDisplayName, matchesCategorySlug, type Banner, type Product } from './types/deal';

function parseRouteFromLocation(): AppRoute {
  const path = window.location.pathname;
  if (path === '/saved') return '/saved';
  if (path === '/admin') return '/admin';
  return '/';
}

function SmartPickShell() {
  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());
  const [firebaseRevision, setFirebaseRevision] = useState(0);
  const [setupOpen, setSetupOpen] = useState(false);

  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [savedIds, setSavedIds] = useState<string[]>([]);

  const [products, setProducts] = useState<Product[]>([]);
  const [banners, setBanners] = useState<Banner[]>([]);
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [rulesPermissionError, setRulesPermissionError] = useState(false);
  const [firestoreOfflineError, setFirestoreOfflineError] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const pendingSaveIdRef = useRef<string | null>(null);
  const firebaseConnected = isFirebaseConfigured();
  const activeProjectId = getActiveFirebaseConfig()?.projectId || '';
  const adminEmail = getAdminEmail();
  const isAdmin = Boolean(user?.emailVerified && user.email?.toLowerCase() === adminEmail);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    if (window.location.pathname !== next) {
      window.history.pushState({}, '', next);
    }
    setRoute(next);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onPopState = () => setRoute(parseRouteFromLocation());
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadProducts = useCallback(async () => {
    setLoadingProducts(true);
    try {
      const { products: list } = await fetchProducts();
      setProducts(list);
      setRulesPermissionError(false);
      setFirestoreOfflineError(false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
        setRulesPermissionError(true);
        setFirestoreOfflineError(false);
      } else if (msg.includes('the client is offline') || msg.includes('unavailable')) {
        setFirestoreOfflineError(true);
        setRulesPermissionError(false);
      } else {
        showToast('Could not reach Firestore. Showing preview deals.');
      }
      setProducts(getFallbackSampleProducts());
    } finally {
      setLoadingProducts(false);
    }
  }, [showToast]);

  const loadBanners = useCallback(async () => {
    try {
      const list = await fetchBanners();
      setBanners(list);
    } catch {
      setBanners(getFallbackSampleBanners());
    }
  }, []);

  useEffect(() => {
    void loadProducts();
    void loadBanners();
  }, [loadProducts, loadBanners, firebaseRevision]);

  useEffect(() => {
    const services = getFirebaseServices();
    if (!services) {
      setUser(null);
      setSavedIds([]);
      setAuthReady(true);
      return;
    }

    setAuthReady(false);
    const unsubscribe = onAuthStateChanged(services.auth, async (nextUser) => {
      setUser(nextUser);
      if (nextUser) {
        try {
          let currentSaved = await syncUserProfile(nextUser);

          // If admin logs in on first run, seed sample deals once
          if (nextUser.emailVerified && nextUser.email?.toLowerCase() === getAdminEmail()) {
            const didSeed = await seedInitialProductsIfNeeded(false);
            if (didSeed) {
              await loadProducts();
            }
          }

          // Complete pending save if shopper clicked Save while logged out
          const pendingId = pendingSaveIdRef.current;
          if (pendingId) {
            pendingSaveIdRef.current = null;
            if (!currentSaved.includes(pendingId)) {
              currentSaved = [pendingId, ...currentSaved];
              await saveUserSavedProducts(nextUser.uid, currentSaved);
              showToast('Deal saved to your wishlist.');
            }
          }
          setSavedIds(currentSaved);
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (msg.includes('Missing or insufficient permissions') || msg.includes('permission-denied')) {
            setRulesPermissionError(true);
          }
          console.error('Auth sync error:', err);
        }
      } else {
        setSavedIds([]);
      }
      setAuthReady(true);
    });

    return () => unsubscribe();
  }, [firebaseRevision, loadProducts, showToast]);

  // Redirect non-admin visitors away from /admin
  useEffect(() => {
    if (authReady && route === '/admin' && !isAdmin) {
      navigate('/');
    }
  }, [authReady, route, isAdmin, navigate]);

  const handleGoogleSignIn = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) {
      setSetupOpen(true);
      return;
    }
    try {
      await signInWithPopup(services.auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('Could not complete Google Sign-In. Check authorized domains.');
      }
    }
  }, [showToast]);

  const handleSignOut = useCallback(async () => {
    const services = getFirebaseServices();
    if (!services) return;
    await signOut(services.auth);
    if (route === '/admin') navigate('/');
    showToast('Signed out.');
  }, [route, navigate, showToast]);

  const handleToggleSave = useCallback(
    async (productId: string) => {
      const services = getFirebaseServices();
      if (!services) {
        setSetupOpen(true);
        return;
      }

      if (!user) {
        pendingSaveIdRef.current = productId;
        await handleGoogleSignIn();
        return;
      }

      const alreadySaved = savedIds.includes(productId);
      const nextSaved = alreadySaved
        ? savedIds.filter((id) => id !== productId)
        : [productId, ...savedIds];

      setSavedIds(nextSaved);
      try {
        await saveUserSavedProducts(user.uid, nextSaved);
        showToast(alreadySaved ? 'Removed from Saved.' : 'Saved to your wishlist.');
      } catch (err) {
        setSavedIds(savedIds);
        showToast(err instanceof Error ? err.message : 'Could not update saved list.');
      }
    },
    [user, savedIds, handleGoogleSignIn, showToast],
  );

  const handleBuyClick = useCallback((productId: string) => {
    setProducts((prev) =>
      prev.map((p) => (p.id === productId ? { ...p, clicks: (p.clicks || 0) + 1 } : p)),
    );
    void trackProductClick(productId);
  }, []);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const matchesCat = matchesCategorySlug(p.category, selectedCategory);
      const catLabel = getCategoryDisplayName(p.category).toLowerCase();
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        catLabel.includes(q) ||
        (p.description || '').toLowerCase().includes(q);
      return matchesCat && matchesSearch;
    });
  }, [products, searchQuery, selectedCategory]);

  return (
    <div className="min-h-screen flex flex-col bg-[#FFF7F0] text-[#1F1F1F]">
      <Navbar
        route={route}
        onNavigate={navigate}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        user={user}
        isAdmin={isAdmin}
        savedCount={savedIds.length}
        onSignIn={handleGoogleSignIn}
        onSignOut={handleSignOut}
      />

      {route === '/' && (
        <AffiliateShoppingCategoriesBar
          selectedSlug={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />
      )}

      {/* Friendly non-sticky banner if Firebase is not connected yet */}
      {!firebaseConnected && (
        <div className="bg-[#FFF1EB] border-b border-[#FFD7C2]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-[#7C2D12]">
              <PlugZap className="w-4 h-4 text-[#E53E00] shrink-0" />
              <span>
                <strong>Firebase not connected</strong> — previewing sample deals. Connect your Firebase project to enable Google Sign-In and Admin publishing.
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSetupOpen(true)}
              className="px-3.5 py-1.5 rounded-xl bg-brand-gradient text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              Connect Firebase
            </button>
          </div>
        </div>
      )}

      {/* Actionable banner if Firestore database is offline or not yet created */}
      {firebaseConnected && firestoreOfflineError && (
        <div className="bg-[#FFF1EB] border-b border-[#FFD7C2]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-start sm:items-center gap-2.5 text-[#7C2D12]">
              <PlugZap className="w-4 h-4 text-[#E53E00] shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>Firestore unavailable</strong> on project{' '}
                <code className="font-mono font-semibold">{activeProjectId || 'your project'}</code>. Make sure you created a Firestore Database in Firebase Console.
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {activeProjectId && (
                <a
                  href={`https://console.firebase.google.com/project/${encodeURIComponent(activeProjectId)}/firestore`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  Open Firestore
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void loadProducts()}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#EFE6DD] text-[#1F1F1F] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Actionable banner if Firebase is connected but Firestore Rules haven't been published yet */}
      {firebaseConnected && rulesPermissionError && (
        <div className="bg-[#FFF1EB] border-b border-[#FFD7C2]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-start sm:items-center gap-2.5 text-[#7C2D12]">
              <ShieldAlert className="w-4 h-4 text-[#E53E00] shrink-0 mt-0.5 sm:mt-0" />
              <span>
                <strong>Publish Firestore Security Rules</strong> on project{' '}
                <code className="font-mono font-semibold">{activeProjectId || 'your project'}</code> to enable live deals &amp; saving. Previewing sample deals meanwhile.
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await fetch('/api/firestore-rules');
                    const text = await res.text();
                    await navigator.clipboard.writeText(text);
                    showToast('Copied firestore.rules to clipboard!');
                  } catch {
                    showToast('Copy firestore.rules from the project root.');
                  }
                }}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#FFD7C2] text-[#E53E00] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy Rules
              </button>
              {activeProjectId && (
                <a
                  href={`https://console.firebase.google.com/project/${encodeURIComponent(activeProjectId)}/firestore/rules`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-brand-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  Open Rules
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                type="button"
                onClick={() => void loadProducts()}
                className="px-3 py-1.5 rounded-xl bg-white border border-[#EFE6DD] text-[#1F1F1F] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Retry
              </button>
            </div>
          </div>
        </div>
      )}

      <main className="flex-1">
        {route === '/' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 sm:py-6 space-y-5 sm:space-y-7">
            {/* Horizontal Auto-Flipping Banner Poster Carousel (stays horizontal on mobile & desktop) */}
            <HeroBannerCarousel
              banners={banners.length > 0 ? banners : getFallbackSampleBanners()}
            />

            <section id="deals-grid" className="scroll-mt-32 space-y-5">
              {/* Mobile Search */}
              <div className="md:hidden relative">
                <Search className="w-4 h-4 text-[#8C827A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search deals..."
                  aria-label="Search deals"
                  className="w-full pl-10 pr-4 py-2.5 rounded-xl bg-white border border-[#EFE6DD] text-sm text-[#1F1F1F] placeholder:text-[#8C827A] focus:outline-none focus:border-[#FF7A00] min-h-[44px]"
                />
              </div>

              {/* Product Grid (Strictly 2 columns on mobile, 3-4 on tablet/desktop) */}
              {loadingProducts ? (
                <ProductSkeletonGrid count={4} />
              ) : filteredProducts.length === 0 ? (
                <div className="bg-white rounded-[16px] border border-[#EFE6DD] p-10 text-center space-y-3">
                  <p className="font-display text-lg font-bold text-[#1F1F1F]">No matching deals</p>
                  <p className="text-sm text-[#6B625B]">Try clearing your search or choosing another category.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('all');
                    }}
                    className="px-4 py-2.5 rounded-xl bg-brand-gradient text-white text-xs font-semibold cursor-pointer min-h-[40px]"
                  >
                    Reset Filters
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
                  {filteredProducts.map((product) => (
                    <ProductCard
                      key={product.id}
                      product={product}
                      isSaved={savedIds.includes(product.id)}
                      onToggleSave={handleToggleSave}
                      onBuyClick={handleBuyClick}
                    />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {route === '/saved' && (
          <SavedPage
            user={user}
            loading={loadingProducts}
            products={products}
            savedIds={savedIds}
            onSignIn={handleGoogleSignIn}
            onBrowseDeals={() => navigate('/')}
            onToggleSave={handleToggleSave}
            onBuyClick={handleBuyClick}
          />
        )}

        {route === '/admin' && isAdmin && (
          <AdminPanel
            products={products}
            banners={banners}
            onRefresh={loadProducts}
            onRefreshBanners={loadBanners}
            firebaseConnected={firebaseConnected}
          />
        )}
      </main>

      {/* Affiliate Disclosure Footer */}
      <footer className="border-t border-[#EFE6DD] bg-white mt-12">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[#6B625B]">
          <p className="text-center sm:text-left">
            As an affiliate, we may earn a commission from qualifying purchases.
          </p>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => navigate('/')}
              className="hover:text-[#1F1F1F] cursor-pointer"
            >
              Deals
            </button>
            <button
              type="button"
              onClick={() => navigate('/saved')}
              className="hover:text-[#1F1F1F] cursor-pointer"
            >
              Saved
            </button>
            {!firebaseConnected && (
              <button
                type="button"
                onClick={() => setSetupOpen(true)}
                className="text-[#E53E00] font-semibold hover:underline cursor-pointer"
              >
                Firebase Setup
              </button>
            )}
          </div>
        </div>
      </footer>

      <FirebaseSetupModal
        isOpen={setupOpen}
        onClose={() => setSetupOpen(false)}
        onConnected={() => {
          setFirebaseRevision((r) => r + 1);
          showToast('Firebase connected! Sign in with Google to continue.');
        }}
      />

      <PWAInstallPrompt />

      {toastMsg && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 bg-[#1F1F1F] text-white text-xs sm:text-sm font-medium px-4 py-2.5 rounded-xl shadow-lg whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <SmartPickShell />
    </ErrorBoundary>
  );
}
