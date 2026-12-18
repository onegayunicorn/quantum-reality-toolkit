// Publish page availability for the host this app is running on. Preview and
// GitHub Pages serve the Publish page with its emblem and standalone catalog.
// The CDN serves the app alone, so the Publish link is hidden there rather
// than leading to a missing page.
export const PUBLISH_HOST_ASSETS = Object.freeze(['publish.html', 'emblem.svg', 'locales/en.json']);

let publishPageProbe = null;

export function isPublishPageServed() {
  if (!publishPageProbe) {
    publishPageProbe = fetch(new URL('./publish.html', import.meta.url))
      .then(response => response.ok)
      .catch(() => false);
  }
  return publishPageProbe;
}

export async function publisherAssetsExpected() {
  // GitHub Pages is an export target, so its publisher assets are always
  // required. A missing file there should fail a test rather than hide the link.
  if (location.hostname.endsWith('.github.io')) return true;
  return isPublishPageServed();
}

export async function hidePublishLinkWhenUnavailable() {
  if (await isPublishPageServed()) return;
  document.querySelectorAll('.publish-nav').forEach(link => { link.hidden = true; });
}
