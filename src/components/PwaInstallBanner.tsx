'use client';

import { useEffect, useState } from 'react';
import { Download, Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'ethswitch-pwa-install-dismissed-v1';

export default function PwaInstallBanner() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showIosHint, setShowIosHint] = useState(false);
  const [dismissed, setDismissed] = useState(true);

  useEffect(() => {
    // Register service worker for installable PWA & offline caching
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);

    if (isStandalone) return;

    try {
      if (localStorage.getItem(DISMISS_KEY) === '1') return;
    } catch {
      // ignore storage errors
    }

    setDismissed(false);

    const ua = window.navigator.userAgent.toLowerCase();
    const isIos = /iphone|ipad|ipod/.test(ua);
    const isSafari = /safari/.test(ua) && !/crios|fxios|edgios/.test(ua);
    if (isIos && isSafari) {
      setShowIosHint(true);
    }

    function handleBeforeInstall(e: Event) {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    }

    function handleInstalled() {
      setDeferredPrompt(null);
      setShowIosHint(false);
      setDismissed(true);
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, []);

  function dismiss() {
    setDismissed(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // ignore
    }
  }

  async function handleInstallClick() {
    if (!deferredPrompt) return;
    await deferredPrompt.prompt();
    const choice = await deferredPrompt.userChoice;
    if (choice.outcome === 'accepted') {
      dismiss();
    }
    setDeferredPrompt(null);
  }

  if (dismissed || (!deferredPrompt && !showIosHint)) {
    return null;
  }

  return (
    <div className="border-b border-minor/30 bg-minor-soft/80 px-4 py-2.5 text-major">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 text-xs">
          <Smartphone className="h-4 w-4 shrink-0 text-minor" />
          {deferredPrompt ? (
            <span>
              <strong>Install EthSwitch FieldForce</strong> on your phone home screen for faster 1-tap check-ins.
            </span>
          ) : (
            <span>
              <strong>Install on iPhone:</strong> tap Safari&apos;s <strong>Share</strong> button, then choose{' '}
              <strong>Add to Home Screen</strong>.
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {deferredPrompt && (
            <button
              type="button"
              onClick={() => void handleInstallClick()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-major px-3 py-1.5 text-xs font-semibold text-white hover:bg-major-dark"
            >
              <Download className="h-3.5 w-3.5" /> Install App
            </button>
          )}
          <button
            type="button"
            onClick={dismiss}
            aria-label="Dismiss install banner"
            className="rounded-lg p-1.5 text-slate-500 hover:bg-white/60 hover:text-major"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}