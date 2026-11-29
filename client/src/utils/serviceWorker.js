/**
 * Service Worker Registration and Lifecycle Manager
 */

let registration = null;

export function registerServiceWorker({ onUpdateAvailable, onInstalled } = {}) {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) {
    return;
  }

  const register = async () => {
    try {
      registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' });

      // Check if there is already a waiting worker
      if (registration.waiting && onUpdateAvailable) {
        onUpdateAvailable(registration);
      }

      // Listen for updates on the active registration
      registration.addEventListener('updatefound', () => {
        const installingWorker = registration.installing;
        if (!installingWorker) return;

        installingWorker.addEventListener('statechange', () => {
          if (installingWorker.state === 'installed') {
            if (navigator.serviceWorker.controller) {
              // New content is available; notify user
              if (onUpdateAvailable) onUpdateAvailable(registration);
            } else {
              // Content is cached for the first time
              if (onInstalled) onInstalled();
            }
          }
        });
      });

      // Periodic update check every 60 minutes
      setInterval(() => {
        registration.update().catch(() => {});
      }, 60 * 60 * 1000);
    } catch (err) {
      console.warn('EduFinix CRM Service Worker registration failed:', err);
    }
  };

  if (document.readyState === 'complete') {
    void register();
  } else {
    window.addEventListener('load', () => void register());
  }

  // Reload page when the new service worker takes control
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!refreshing) {
      refreshing = true;
      window.location.reload();
    }
  });
}

export function applyUpdate(reg = registration) {
  if (reg && reg.waiting) {
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  }
}
