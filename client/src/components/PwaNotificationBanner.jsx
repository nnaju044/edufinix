import { useState, useEffect } from 'react';
import { applyUpdate } from '../utils/serviceWorker.js';

export default function PwaNotificationBanner({ updateRegistration }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [showInstallPrompt, setShowInstallPrompt] = useState(false);
  const [showUpdatePrompt, setShowUpdatePrompt] = useState(false);

  useEffect(() => {
    // 1. Listen for Chrome / Android beforeinstallprompt
    function handleBeforeInstallPrompt(e) {
      e.preventDefault();
      setDeferredPrompt(e);
      // Only show if not previously dismissed this session
      const dismissed = sessionStorage.getItem('edufinix_install_dismissed');
      if (!dismissed) {
        setShowInstallPrompt(true);
      }
    }

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    };
  }, []);

  useEffect(() => {
    if (updateRegistration) {
      setShowUpdatePrompt(true);
    }
  }, [updateRegistration]);

  async function handleInstall() {
    if (!deferredPrompt) return;
    setShowInstallPrompt(false);
    deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    if (outcome === 'accepted') {
      console.log('User accepted PWA installation');
    }
    setDeferredPrompt(null);
  }

  function handleDismissInstall() {
    setShowInstallPrompt(false);
    sessionStorage.setItem('edufinix_install_dismissed', 'true');
  }

  function handleUpdate() {
    setShowUpdatePrompt(false);
    applyUpdate(updateRegistration);
  }

  if (!showUpdatePrompt && !showInstallPrompt) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md animate-fade-in sm:left-auto sm:right-6">
      {/* Update Available Banner */}
      {showUpdatePrompt && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-teal-500/30 bg-slate-900/95 p-4 text-xs shadow-2xl backdrop-blur-md ring-1 ring-white/10 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-teal/20 text-brand-teal ring-1 ring-brand-teal/40">
              <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15" />
              </svg>
            </div>
            <div>
              <p className="font-bold text-slate-100">Update Available</p>
              <p className="text-[11px] text-slate-400">A new version of EduFinix CRM is ready.</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleUpdate}
            className="touch-target rounded-xl bg-brand-teal px-3.5 py-2 font-bold text-white shadow-sm hover:bg-teal-600 transition"
          >
            Update
          </button>
        </div>
      )}

      {/* Install PWA Prompt Banner */}
      {showInstallPrompt && !showUpdatePrompt && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-900/95 p-4 text-xs shadow-2xl backdrop-blur-md ring-1 ring-white/10 text-white">
          <div className="flex items-center gap-3">
            <img src="/apple-touch-icon.png" alt="EduFinix" className="h-9 w-9 rounded-xl object-contain shadow-sm" />
            <div>
              <p className="font-bold text-slate-100">Install EduFinix App</p>
              <p className="text-[11px] text-slate-400">Add CRM to home screen for faster access.</p>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleDismissInstall}
              className="touch-target rounded-xl px-2.5 py-1.5 text-slate-400 hover:text-white"
            >
              Later
            </button>
            <button
              type="button"
              onClick={handleInstall}
              className="touch-target rounded-xl bg-brand-navy border border-brand-teal/40 px-3 py-1.5 font-bold text-white shadow-sm hover:bg-slate-800 transition"
            >
              Install
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
