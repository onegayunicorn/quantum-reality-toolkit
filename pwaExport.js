// Install support for the GitHub Pages copy. Browsers offer "Install" only for
// an HTTPS page that has a web app manifest, PNG icons, and a service worker
// that handles fetch. The platform supplies those for its own published copy;
// this module generates them for the static export so the same app installs there.
const PWA_COLOR = '#081422';
const PWA_NAME = 'Quantum Reality Toolkit';
const PWA_SHORT_NAME = 'Quantum Toolkit';
const PWA_DESCRIPTION = 'A local-first reality-model workbench that separates computation, simulation, hypothesis, and evidence.';
const ICON_SIZES = [192, 512];
const PNG_SIGNATURE = [137, 80, 78, 71, 13, 10, 26, 10];
const INSTALL_HEAD = `  <link rel="manifest" href="manifest.json">
  <meta name="theme-color" content="${PWA_COLOR}">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="${PWA_SHORT_NAME}">
  <link rel="icon" type="image/png" sizes="192x192" href="icons/icon-192.png">
  <link rel="apple-touch-icon" href="icons/icon-192.png">
  <script>
    if ('serviceWorker' in navigator) {
      window.addEventListener('load', function () {
        navigator.serviceWorker.register('sw.js').catch(function (error) {
          console.warn('Offline support could not be enabled', error);
        });
      });
    }
  </script>
`;

function sizedSvg(svgText, size) {
  const parsed = new DOMParser().parseFromString(svgText, 'image/svg+xml');
  const root = parsed.documentElement;
  if (parsed.querySelector('parsererror') || root.localName !== 'svg') throw new Error('The emblem is not a valid SVG.');
  if (!root.getAttribute('xmlns')) root.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
  root.setAttribute('width', String(size));
  root.setAttribute('height', String(size));
  return new XMLSerializer().serializeToString(root);
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error('The emblem could not be drawn for the app icon.'));
    image.src = url;
  });
}

function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => (blob ? resolve(blob) : reject(new Error('The app icon could not be encoded.'))), 'image/png');
  });
}

// Draws the emblem on a solid navy square, one PNG per size the manifest lists.
export async function renderEmblemIcons(emblemSvg) {
  const icons = {};
  for (const size of ICON_SIZES) {
    const url = URL.createObjectURL(new Blob([sizedSvg(emblemSvg, size)], { type: 'image/svg+xml' }));
    try {
      const image = await loadImage(url);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is unavailable, so app icons cannot be drawn.');
      context.fillStyle = PWA_COLOR;
      context.fillRect(0, 0, size, size);
      context.drawImage(image, 0, 0, size, size);
      const png = await canvasToPng(canvas);
      icons[`icons/icon-${size}.png`] = new Uint8Array(await png.arrayBuffer());
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  return icons;
}

// Reads width and height from the IHDR chunk; returns null when bytes are not a PNG.
export function pngSize(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 24) return null;
  if (PNG_SIGNATURE.some((value, index) => bytes[index] !== value)) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return { width: view.getUint32(16), height: view.getUint32(20) };
}

function buildManifest() {
  const manifest = {
    name: PWA_NAME,
    short_name: PWA_SHORT_NAME,
    description: PWA_DESCRIPTION,
    lang: 'en',
    start_url: './index.html',
    scope: './',
    display: 'standalone',
    background_color: PWA_COLOR,
    theme_color: PWA_COLOR,
    icons: ICON_SIZES.map(size => ({ src: `icons/icon-${size}.png`, sizes: `${size}x${size}`, type: 'image/png', purpose: 'any' }))
  };
  return `${JSON.stringify(manifest, null, 2)}\n`;
}

function injectInstallHead(html) {
  const text = String(html);
  if (!/<\/head>/i.test(text)) throw new Error('A page needs a head element before install metadata can be added.');
  return text.replace(/<\/head>/i, () => `${INSTALL_HEAD}</head>`);
}

// FNV-1a over every exported byte. Each sync gets a new cache name, so
// installed copies refresh when the content changes.
function fingerprint(files) {
  const encoder = new TextEncoder();
  let hash = 0x811c9dc5;
  for (const path of Object.keys(files).sort()) {
    const content = files[path];
    for (const bytes of [encoder.encode(path), typeof content === 'string' ? encoder.encode(content) : content]) {
      for (let index = 0; index < bytes.length; index += 1) {
        hash = Math.imul(hash ^ bytes[index], 0x01000193);
      }
    }
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

// Network-first: a re-sync shows on the next load, and cached copies keep the
// app usable offline. The precache list is generated from the export itself.
function buildServiceWorker(precacheUrls, buildId) {
  const cacheName = `qrt-pages-1.3.0-${buildId}`;
  return `// Generated for the GitHub Pages copy of Quantum Reality Toolkit.
const CACHE_NAME = ${JSON.stringify(cacheName)};
const PRECACHE_URLS = ${JSON.stringify(precacheUrls)};

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(cache => Promise.all(PRECACHE_URLS.map(url => cache.add(url).catch(() => undefined))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(key => key.startsWith('qrt-pages-') && key !== CACHE_NAME).map(key => caches.delete(key))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(networkFirst(request));
});

async function networkFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  try {
    const response = await fetch(request);
    if (response.ok && response.type === 'basic') {
      cache.put(request, response.clone()).catch(() => undefined);
    }
    return response;
  } catch (error) {
    const cached = await cache.match(request, { ignoreSearch: true });
    if (cached) return cached;
    if (request.mode === 'navigate') {
      const shell = await cache.match('./index.html');
      if (shell) return shell;
    }
    throw error;
  }
}
`;
}

// Install files for the export: manifest, worker, icons, and the install head on
// each HTML page that can offer install. The worker precaches everything exported.
export function buildPwaFiles(files, icons = {}) {
  const headed = {};
  for (const path of ['index.html', 'publish.html']) {
    if (typeof files[path] === 'string') headed[path] = injectInstallHead(files[path]);
  }
  const manifest = buildManifest();
  const pages = { ...files, ...headed, ...icons, 'manifest.json': manifest };
  const precacheUrls = ['./', ...Object.keys(pages)
    .filter(path => !path.startsWith('.') && !path.endsWith('.md'))
    .sort()
    .map(path => `./${path}`)];
  return {
    ...headed,
    'manifest.json': manifest,
    'sw.js': buildServiceWorker(precacheUrls, fingerprint(pages)),
    ...icons
  };
}
