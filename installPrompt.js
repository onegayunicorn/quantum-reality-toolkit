// Install control for the publish page. Browsers offer installation only when
// the GitHub Pages copy has its manifest, icons, and service worker, and only
// from a user gesture. This card reports what the browser allows; it never
// installs on its own.
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;

const MESSAGES = {
  ready: 'publish.installReady',
  done: 'publish.installDone',
  ios: 'publish.installIos',
  waiting: 'publish.installWaiting',
  declined: 'publish.installDeclined',
  failed: 'publish.installFailed'
};

let deferredPrompt = null;
let showState = null;

// Listeners attach when this module loads, so an early install offer is not missed.
window.addEventListener('beforeinstallprompt', event => {
  event.preventDefault();
  deferredPrompt = event;
  showState?.('ready');
});

window.addEventListener('appinstalled', () => {
  deferredPrompt = null;
  showState?.('done', 'success');
});

function isStandalone() {
  return window.matchMedia?.('(display-mode: standalone)').matches === true || navigator.standalone === true;
}

function isIosDevice() {
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export function initInstallCard({ button, status }) {
  const show = (state, type = '') => {
    button.hidden = state !== 'ready';
    button.disabled = false;
    status.className = `publish-status${type ? ` ${type}` : ''}`;
    status.textContent = t(MESSAGES[state]);
  };
  showState = show;

  button.addEventListener('click', async () => {
    if (!deferredPrompt) return;
    const installEvent = deferredPrompt;
    button.disabled = true;
    try {
      // The prompt is requested synchronously inside the click, which browsers require.
      await installEvent.prompt();
      const choice = await installEvent.userChoice;
      deferredPrompt = null;
      if (choice?.outcome === 'accepted') show('done', 'success');
      else show('declined');
    } catch (error) {
      console.warn('Install prompt failed', error);
      deferredPrompt = null;
      show('failed', 'error');
    }
  });

  if (isStandalone()) show('done', 'success');
  else if (deferredPrompt) show('ready');
  else if (isIosDevice()) show('ios');
  else show('waiting');
}
