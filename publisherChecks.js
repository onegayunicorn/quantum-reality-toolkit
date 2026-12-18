import { WORKSPACE_FILES, OWNER, REPO, PAGES_URL, MAIN_APP_URL, cleanTag, sanitizeEmblem, buildPublishFiles, createPublishZip, syncToGitHub, stripPlatformMarkup } from './publisher.js';
import { translate } from './standaloneI18n.js';
import { PUBLISH_HOST_ASSETS, publisherAssetsExpected } from './publishAvailability.js';
import { pngSize, renderEmblemIcons } from './pwaExport.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;

export async function runPublisherChecks() {
  const results = [];
  const run = async (name, callback) => {
    try { results.push(await callback()); }
    catch (error) { results.push({ name, pass: false, detail: String(error) }); }
  };
  await run('test_publisher_manifest', () => {
    const unique = new Set(WORKSPACE_FILES);
    const required = ['index.html', 'main.js', 'styles.css', 'locales/en.json', 'emblem.svg', 'publish.html', 'publish.js', 'publisher.js'];
    const pass = unique.size === WORKSPACE_FILES.length && required.every(path => unique.has(path)) && WORKSPACE_FILES.every(path => !path.startsWith('_miniapp/') && !path.includes('miniapp.i18n.json'));
    return { name: 'test_publisher_manifest', pass, detail: t('tests.publisherManifest', { count: WORKSPACE_FILES.length }) };
  });
  await run('test_publisher_sources_fetch', async () => {
    const expected = await publisherAssetsExpected();
    const required = expected ? WORKSPACE_FILES : WORKSPACE_FILES.filter(path => !PUBLISH_HOST_ASSETS.includes(path));
    const responses = await Promise.all(required.map(path => fetch(new URL(`./${path}`, import.meta.url))));
    const missing = responses.map((response, index) => ({ response, path: required[index] })).filter(item => !item.response.ok).map(item => item.path);
    const scope = expected ? '' : ` ${t('tests.publishHostScope')}`;
    return { name: 'test_publisher_sources_fetch', pass: missing.length === 0, detail: t('tests.publisherSourcesFetch', { count: responses.length - missing.length, missing: missing.join(', ') || '—' }) + scope };
  });
  await run('test_publisher_brand', () => {
    const emblem = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><script>alert(1)</script><circle onclick="alert(1)" cx="5" cy="5" r="4"/></svg>';
    let rejected = false;
    try { sanitizeEmblem(emblem); } catch { rejected = true; }
    const safe = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
    const files = buildPublishFiles({ 'index.html': '<html></html>' }, safe, 'onegayunicorn · Ω-TJP-Ω1');
    const brand = JSON.parse(files['brand.json']);
    const pass = rejected && brand.owner === OWNER && brand.repository === REPO && brand.pages === PAGES_URL && brand.mainApp === MAIN_APP_URL && brand.entry === 'index.html' && MAIN_APP_URL === `${PAGES_URL}index.html` && files['PAGES.md'].includes(MAIN_APP_URL) && files['.nojekyll'] === '' && files['README.md'].includes('onegayunicorn');
    return { name: 'test_publisher_brand', pass, detail: t('tests.publisherBrand') };
  });
  await run('test_publisher_tag_guards', () => {
    let rejected = 0;
    for (const value of ['', 'x'.repeat(41)]) {
      try { cleanTag(value); } catch { rejected += 1; }
    }
    return { name: 'test_publisher_tag_guards', pass: rejected === 2 && cleanTag(' Ω-TJP-Ω1 ') === 'Ω-TJP-Ω1', detail: t('tests.publisherTags', { rejected }) };
  });
  await run('test_publisher_zip', async () => {
    const blob = createPublishZip({ 'folder/test.txt': 'hello' });
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const view = new DataView(bytes.buffer);
    const pass = blob.type === 'application/zip' && view.getUint32(0, true) === 0x04034b50 && view.getUint32(bytes.length - 22, true) === 0x06054b50 && view.getUint32(14, true) === 0x3610a686;
    return { name: 'test_publisher_zip', pass, detail: t('tests.publisherZip', { bytes: bytes.length }) };
  });
  await run('test_publisher_sync_guard', async () => {
    let rejected = false;
    try { await syncToGitHub({ token: '', branch: 'main', message: 'test', files: { 'a.txt': 'a' } }); }
    catch { rejected = true; }
    return { name: 'test_publisher_sync_guard', pass: rejected, detail: t('tests.publisherSyncGuard') };
  });
  await run('test_standalone_translation', () => {
    const catalog = { app: { title: 'Toolkit {name}' } };
    return { name: 'test_standalone_translation', pass: translate(catalog, 'app.title', { name: 'Ω' }) === 'Toolkit Ω' && translate(catalog, 'missing.key') === 'missing.key', detail: t('tests.standaloneTranslation') };
  });
  await run('test_publisher_strips_platform_markup', () => {
    const served = '<!DOCTYPE html><html lang="en"><head><link rel="preload" href="_miniapp/i18n/manifest.json" as="fetch" type="application/json" crossorigin="anonymous">\n<script>\n(function() {\n  if (window.__miniappPreviewInstrumented) return;\n  window.__miniappPreviewInstrumented = true;\n})();\n</script><script src="https://miniapps.ai/sdk/miniapps-ai-v1.js"></script><script src="https://miniapps.ai/sdk/miniapp-i18n-v1.js"></script><script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.7/dist/chart.umd.min.js"></script></head><body><main>App</main><script type="module" src="bootstrap.js"></script></body></html>';
    const clean = stripPlatformMarkup(served);
    const pass = !/_miniapp|__miniappPreviewInstrumented|miniapps\.ai\/sdk/.test(clean) && clean.includes('chart.umd.min.js') && clean.includes('<main>App</main>') && clean.includes('<script type="module" src="bootstrap.js"></script>');
    return { name: 'test_publisher_strips_platform_markup', pass, detail: t('tests.platformMarkup') };
  });
  await run('test_standalone_catalog_served', async () => {
    const activeText = window.miniappI18n?.t?.('app.title');
    const activeOk = typeof activeText === 'string' && activeText !== 'app.title';
    const catalogResponse = await fetch(new URL('./locales/en.json', import.meta.url));
    if (!catalogResponse.ok) {
      return { name: 'test_standalone_catalog_served', pass: activeOk, detail: activeOk ? t('tests.catalogNotServed') : t('tests.catalogActiveFailed') };
    }
    const catalog = await catalogResponse.json();
    const paths = ['index.html', ...((await publisherAssetsExpected()) ? ['publish.html'] : [])];
    const markup = await Promise.all(paths.map(async path => {
      const response = await fetch(new URL(`./${path}`, import.meta.url));
      if (!response.ok) throw new Error(`${path} returned ${response.status}`);
      return response.text();
    }));
    const keys = [...new Set(markup.flatMap(html => [...html.matchAll(/data-i18n(?:-[a-z-]+)?="([^"]+)"/g)].map(match => match[1])))];
    const missing = keys.filter(key => translate(catalog, key) === key);
    const catalogOk = translate(catalog, 'app.title') !== 'app.title' && missing.length === 0;
    const detail = !activeOk ? t('tests.catalogActiveFailed') : missing.length ? t('tests.catalogMissing', { missing: missing.join(', ') }) : t('tests.catalogResolved', { count: keys.length });
    return { name: 'test_standalone_catalog_served', pass: activeOk && catalogOk, detail };
  });
  await run('test_skeleton_studio_audit', async () => {
    const checks = {};
    for (const path of ['index.html', 'main.js', 'evidenceLedger.js', 'evidenceLedgerLab.js', 'publisher.js', 'quantumElements.js', 'alchemyElementBridge.js', 'alchemyElementsLab.js', 'solver.js', 'advancedChecks.js']) {
      const response = await fetch(new URL(`./${path}`, import.meta.url));
      checks[path] = response.ok ? await response.text() : '';
    }
    const entryOk = checks['index.html'].includes('<script type="module" src="bootstrap.js">') && checks['index.html'].includes('panel-evidence-ledger');
    const wiringOk = checks['main.js'].includes("from './evidenceLedgerLab.js'") && checks['main.js'].includes('initEvidenceLedgerLab(toast)') && checks['main.js'].includes('recordExperiment(');
    const fields = ['module', 'modelType', 'equation', 'inputs', 'seed', 'result', 'uncertainty', 'status', 'exportHash'];
    const ledgerOk = fields.every(field => checks['evidenceLedger.js'].includes(field)) && checks['evidenceLedger.js'].includes("STATUSES = Object.freeze(['PROPOSED'");
    const receiptOk = checks['evidenceLedgerLab.js'].includes('copyReceipt(record)') && checks['index.html'].includes('data-tab="evidence-ledger"');
    const freezeOk = checks['index.html'].includes('Toolkit v1.3.0') && checks['publisher.js'].includes('v1.3.0') && checks['publisher.js'].includes('MAIN_APP_URL = `${PAGES_URL}index.html`');
    const elementOk = WORKSPACE_FILES.includes('quantumElements.js') && WORKSPACE_FILES.includes('alchemyElementBridge.js') && WORKSPACE_FILES.includes('alchemyElementsLab.js') &&
      checks['quantumElements.js'].includes('export const ELEMENTS') && checks['quantumElements.js'].includes('slaterShielding') &&
      checks['alchemyElementBridge.js'].includes('mapElementToAlchemy') && checks['alchemyElementBridge.js'].includes('nuclearBindingEnergy') &&
      checks['alchemyElementsLab.js'].includes("modelType: 'computation'") && checks['alchemyElementsLab.js'].includes("modelType: 'hypothesis'") &&
      checks['main.js'].includes('initAlchemyElementsLab(') && checks['main.js'].includes('runAlchemyElementChecks()') &&
      checks['index.html'].includes('id="qeElement"') && checks['index.html'].includes('id="qeReceiptBtn"') &&
      checks['solver.js'].includes('psi.re.length !== N') && checks['advancedChecks.js'].includes('test_tdse_split_frame_observables');
    const pass = entryOk && wiringOk && ledgerOk && receiptOk && freezeOk && elementOk;
    return { name: 'test_skeleton_studio_audit', pass, detail: t('tests.skeletonAudit') };
  });
  await run('test_pwa_export_contract', () => {
    const headerOnlyPng = size => {
      const bytes = new Uint8Array(33);
      bytes.set([137, 80, 78, 71, 13, 10, 26, 10], 0);
      const view = new DataView(bytes.buffer);
      view.setUint32(16, size);
      view.setUint32(20, size);
      return bytes;
    };
    const safe = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg>';
    const page = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><title>App</title></head><body><main>App</main></body></html>';
    const icons = { 'icons/icon-192.png': headerOnlyPng(192), 'icons/icon-512.png': headerOnlyPng(512) };
    const files = buildPublishFiles({ 'index.html': page, 'main.js': 'export {};' }, safe, 'onegayunicorn · Ω-TJP-Ω1', { icons });
    const manifest = JSON.parse(files['manifest.json']);
    const worker = files['sw.js'];
    const precache = JSON.parse(worker.match(/PRECACHE_URLS = (\[.*?\]);/)[1]);
    const iconsOk = manifest.icons.length === 2 && manifest.icons.every(icon => pngSize(files[icon.src])?.width === Number(icon.sizes.split('x')[0]));
    const indexOk = files['index.html'].includes('rel="manifest" href="manifest.json"') && files['index.html'].includes("navigator.serviceWorker.register('sw.js')") && files['index.html'].includes('rel="apple-touch-icon"') && !files['index.html'].includes('_miniapp');
    const workerOk = worker.includes("addEventListener('fetch'") && /CACHE_NAME = "qrt-pages-1\.3\.0-[0-9a-f]{8}"/.test(worker) && precache.includes('./index.html') && precache.includes('./icons/icon-192.png') && precache.includes('./manifest.json');
    const pass = manifest.start_url === './index.html' && manifest.scope === './' && manifest.display === 'standalone' && iconsOk && indexOk && workerOk;
    return { name: 'test_pwa_export_contract', pass, detail: t('tests.pwaContract', { start: manifest.start_url, icons: manifest.icons.length, precache: precache.length }) };
  });
  await run('test_pwa_icon_render', async () => {
    const response = await fetch(new URL('./emblem.svg', import.meta.url));
    if (!response.ok) throw new Error(`emblem.svg returned ${response.status}`);
    const icons = await renderEmblemIcons(sanitizeEmblem(await response.text()));
    const sizes = [192, 512].map(size => pngSize(icons[`icons/icon-${size}.png`])?.width ?? 0);
    return { name: 'test_pwa_icon_render', pass: sizes[0] === 192 && sizes[1] === 512, detail: t('tests.pwaIcons', { sizes: sizes.join(' and ') }) };
  });
  await run('test_pwa_live_assets', async () => {
    if (!location.hostname.endsWith('.github.io')) {
      return { name: 'test_pwa_live_assets', pass: true, detail: t('tests.pwaNotApplicable') };
    }
    const paths = ['manifest.json', 'sw.js', 'icons/icon-192.png', 'icons/icon-512.png'];
    const responses = await Promise.all(paths.map(path => fetch(new URL(`./${path}`, import.meta.url))));
    const missing = paths.filter((path, index) => !responses[index].ok);
    if (missing.length) return { name: 'test_pwa_live_assets', pass: false, detail: t('tests.pwaLiveMissing', { missing: missing.join(', ') }) };
    const manifest = await responses[0].json();
    const worker = await responses[1].text();
    const indexHtml = await (await fetch(new URL('./index.html', import.meta.url))).text();
    const pass = manifest.display === 'standalone' && manifest.start_url === './index.html' && manifest.icons?.length === 2 && worker.includes("addEventListener('fetch'") && indexHtml.includes('rel="manifest"');
    return { name: 'test_pwa_live_assets', pass, detail: t('tests.pwaLive', { icons: 2 }) };
  });
  return results;
}
