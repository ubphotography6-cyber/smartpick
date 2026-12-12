import { Bookmark, LogOut, Search, ShieldCheck, ShoppingBag, User as UserIcon } from 'lucide-react';
import type { User } from 'firebase/auth';

export type AppRoute = '/' | '/saved' | '/admin' | '/deal';

interface NavbarProps {
  route: AppRoute;
  onNavigate: (next: AppRoute) => void;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  user: User | null;
  isAdmin: boolean;
  savedCount: number;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function Navbar({
  route,
  onNavigate,
  searchQuery,
  onSearchChange,
  user,
  isAdmin,
  savedCount,
  onSignIn,
  onSignOut,
}: NavbarProps) {
  return (
    <header className="sticky top-0 z-30 bg-brand-gradient text-white shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-4 sm:gap-8">
        {/* Zone 1: Single-line Brand Wordmark */}
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="flex items-center gap-2 font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ShoppingBag className="w-5 h-5 shrink-0" />
          <span>SmartPick</span>
        </button>

        {/* Zone 2: Search Bar (desktop) + Single-line Nav Links */}
        <div className="flex items-center gap-5 flex-1 justify-end md:justify-center max-w-2xl">
          {route === '/' && (
            <div className="hidden md:flex items-center relative w-full max-w-sm">
              <Search className="w-4 h-4 text-white/75 absolute left-3 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder="Search deals..."
                aria-label="Search deals"
                className="w-full pl-9 pr-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/20 focus:bg-white text-white focus:text-[#1F1F1F] placeholder:text-white/80 focus:placeholder:text-[#8C827A] text-sm outline-none transition-colors"
              />
            </div>
          )}

          <nav className="flex items-center gap-4 sm:gap-5 text-sm font-medium">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className={`whitespace-nowrap shrink-0 py-1 cursor-pointer transition-opacity ${
                route === '/' ? 'underline underline-offset-4 decoration-2' : 'opacity-85 hover:opacity-100'
              }`}
            >
              Deals
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/saved')}
              className={`inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 py-1 cursor-pointer transition-opacity ${
                route === '/saved' ? 'underline underline-offset-4 decoration-2' : 'opacity-85 hover:opacity-100'
              }`}
            >
              <Bookmark className="w-4 h-4 shrink-0" />
              <span>Saved{savedCount > 0 ? ` (${savedCount})` : ''}</span>
            </button>

            {isAdmin && (
              <button
                type="button"
                onClick={() => onNavigate('/admin')}
                className={`inline-flex items-center gap-1 whitespace-nowrap shrink-0 py-1 cursor-pointer transition-opacity ${
                  route === '/admin' ? 'underline underline-offset-4 decoration-2' : 'opacity-85 hover:opacity-100'
                }`}
              >
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>Admin</span>
              </button>
            )}
          </nav>
        </div>

        {/* Zone 3: Single Primary Auth Action */}
        <div className="flex items-center gap-2 shrink-0">
          {user ? (
            <div className="flex items-center gap-2">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Account'}
                  referrerPolicy="no-referrer"
                  className="w-8 h-8 rounded-full border border-white/40 object-cover"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
                  <UserIcon className="w-4 h-4" />
                </div>
              )}
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer min-h-[36px]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="px-3.5 py-2 rounded-xl bg-white text-[#E53E00] hover:bg-[#FFF7F0] text-xs sm:text-sm font-semibold whitespace-nowrap shrink-0 shadow-sm cursor-pointer min-h-[38px] transition-colors"
            >
              Sign In
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
