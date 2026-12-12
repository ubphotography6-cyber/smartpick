import { useState } from 'react';
import { Download, ExternalLink, Share, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

const DISMISS_SESSION_KEY = 'smartpick_pwa_popup_dismissed';

export function PWAInstallPrompt() {
  const {
    isStandalone,
    isInstalledOnDevice,
    hasNativePrompt,
    isIOS,
    install,
    resetInstalledState,
  } = usePWAInstall();

  const [dismissed, setDismissed] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(DISMISS_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [showManualSteps, setShowManualSteps] = useState(false);
  const [showOpenGuide, setShowOpenGuide] = useState(false);
  const [installing, setInstalling] = useState(false);

  // Never show any Install or Open App popup inside the installed app itself
  if (isStandalone || dismissed) {
    return null;
  }

  function handleDismiss() {
    setDismissed(true);
    try {
      sessionStorage.setItem(DISMISS_SESSION_KEY, '1');
    } catch {
      // ignore
    }
  }

  async function handleInstallClick() {
    if (hasNativePrompt) {
      setInstalling(true);
      try {
        const outcome = await install();
        if (outcome === 'accepted') {
          setShowManualSteps(false);
        }
      } finally {
        setInstalling(false);
      }
      return;
    }
    setShowManualSteps((prev) => !prev);
  }

  function handleOpenAppClick() {
    setShowOpenGuide(true);
  }

  return (
    <aside
      aria-label={isInstalledOnDevice ? 'Open SmartPick App' : 'Install SmartPick App'}
      className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-6 sm:bottom-6 sm:w-[390px] z-40"
    >
      <div className="bg-white rounded-[16px] border border-[#FFD7BA] shadow-2xl p-4 space-y-3">
        <div className="flex items-start gap-3">
          <img
            src="/pwa-192x192.png"
            alt="SmartPick App"
            className="w-12 h-12 rounded-xl shrink-0 shadow-sm border border-[#FFE5D1]"
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h2 className="font-display text-base font-bold text-[#1F1F1F] leading-tight">
                {isInstalledOnDevice ? 'Open in SmartPick App' : 'Install SmartPick App'}
              </h2>
              <button
                type="button"
                onClick={handleDismiss}
                aria-label="Close popup"
                className="p-1 rounded-lg text-[#7A6F67] hover:text-[#1F1F1F] hover:bg-[#FFF7F0] cursor-pointer -mt-1 -mr-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6B625B] mt-1 leading-relaxed">
              {isInstalledOnDevice
                ? 'SmartPick is already installed on your device. Switch to the app for a full-screen experience.'
                : 'Add SmartPick to your home screen for instant deal alerts and faster app-like browsing.'}
            </p>
          </div>
        </div>

        {isInstalledOnDevice ? (
          <div className="space-y-2.5">
            <button
              type="button"
              onClick={handleOpenAppClick}
              className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer"
            >
              <ExternalLink className="w-4 h-4" />
              <span>Open App</span>
            </button>

            {showOpenGuide && (
              <div className="rounded-xl bg-[#FFF7F0] border border-[#FFE1C9] px-3 py-2.5 text-xs text-[#4A443F] space-y-1">
                <p className="font-semibold text-[#1F1F1F] inline-flex items-center gap-1.5">
                  <Smartphone className="w-3.5 h-3.5 text-[#E53E00]" />
                  <span>Launch SmartPick App:</span>
                </p>
                <p>
                  Tap the <strong>Open in SmartPick</strong> icon in Chrome&apos;s address bar (or menu <strong>⋮</strong>), or open <strong>SmartPick</strong> directly from your Home Screen.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setShowOpenGuide(false);
                resetInstalledState();
              }}
              className="w-full text-center text-[11px] font-medium text-[#7A6F67] hover:text-[#E53E00] cursor-pointer"
            >
              Uninstalled the app? Show Install button
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <button
              type="button"
              disabled={installing}
              onClick={handleInstallClick}
              className="w-full min-h-[42px] px-4 py-2.5 rounded-xl bg-brand-gradient bg-brand-gradient-hover text-white text-sm font-semibold inline-flex items-center justify-center gap-2 shadow-sm cursor-pointer disabled:opacity-60"
            >
              {isIOS ? <Share className="w-4 h-4" /> : <Download className="w-4 h-4" />}
              <span>{installing ? 'Installing...' : 'Install App'}</span>
            </button>

            {showManualSteps && (
              <div className="rounded-xl bg-[#FFF7F0] border border-[#FFE1C9] px-3 py-2.5 text-xs text-[#4A443F] space-y-1">
                {isIOS ? (
                  <p>
                    1. Tap the <strong>Share</strong> icon in Safari.<br />
                    2. Scroll down and tap <strong>Add to Home Screen</strong>.
                  </p>
                ) : (
                  <p>
                    Tap Chrome&apos;s menu (<strong>⋮</strong>) at the top right and choose{' '}
                    <strong>Install app</strong> or <strong>Add to Home screen</strong>.
                  </p>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
