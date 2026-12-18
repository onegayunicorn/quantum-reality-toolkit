// Generated for the GitHub Pages copy of Quantum Reality Toolkit.
const CACHE_NAME = "qrt-pages-1.3.0-4e497f6c";
const PRECACHE_URLS = ["./","./advancedChecks.js","./alchemyElementBridge.js","./alchemyElementsLab.js","./alchemyEngine.js","./alchemyLab.js","./analyticsProject.js","./bootstrap.js","./brand.json","./controlEngine.js","./controlLab.js","./controlProject.js","./dashboard.js","./dynamics.js","./emblem.svg","./entanglementEngine.js","./entanglementLab.js","./evidenceGate.js","./evidenceLedger.js","./evidenceLedgerLab.js","./extendedProjectFiles.js","./fieldLab.js","./icons/icon-192.png","./icons/icon-512.png","./index.html","./installPrompt.js","./locales/en.json","./main.js","./manifest.json","./oppositeConstants.js","./oppositeEngine.js","./oppositeLab.js","./oppositeProject.js","./physicsGuide.js","./projectExport.js","./projectFiles.js","./publish.css","./publish.html","./publish.js","./publishAvailability.js","./publisher.js","./publisherChecks.js","./pwaExport.js","./quantumComputing.js","./quantumElements.js","./quantumTunnelling.js","./realityBridge.js","./sensorAnalysis.js","./sensorLab.js","./sha256.js","./solver.js","./standaloneI18n.js","./stateTransition.js","./stateTransitionProject.js","./styles.css","./timeLab.js"];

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
