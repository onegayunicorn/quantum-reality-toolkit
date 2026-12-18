import { initStandaloneI18n } from './standaloneI18n.js';
import { downloadBlob } from './projectExport.js';
import { renderEmblemIcons } from './pwaExport.js';
import { initInstallCard } from './installPrompt.js';
import {
  REPO_URL, MAIN_APP_URL, WORKSPACE_FILES, loadWorkspaceFiles, sanitizeEmblem,
  buildPublishFiles, createPublishZip, syncToGitHub, enableGithubPages
} from './publisher.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
let preparedFiles = null;
let preparedSignature = '';
let defaultEmblem = '';
let busy = false;

function status(id, key, type = '', values) {
  const element = $(id);
  element.textContent = t(key, values);
  element.className = `publish-status${type ? ` ${type}` : ''}`;
}

function errorMessage(error) {
  const message = String(error?.message || error);
  if (/Failed to fetch|NetworkError|Load failed/i.test(message)) return t('publish.networkError');
  if (/401|Bad credentials/i.test(message)) return t('publish.authError');
  if (/403|Resource not accessible|permission/i.test(message)) return t('publish.permissionError');
  if (/404|Not Found/i.test(message)) return t('publish.notFoundError');
  return message.slice(0, 500);
}

function setBusy(value) {
  busy = value;
  ['downloadAppBtn', 'syncBtn', 'pagesBtn'].forEach(id => { $(id).disabled = value; });
}

function signature() {
  return JSON.stringify([$('tagInput').value, $('emblemInput').files[0]?.name, $('emblemInput').files[0]?.lastModified, $('emblemInput').files[0]?.size]);
}

async function selectedEmblem() {
  const file = $('emblemInput').files[0];
  if (!file) return defaultEmblem;
  if (file.size > 262144) throw new Error(t('publish.emblemSize'));
  return sanitizeEmblem(await file.text());
}

async function renderInstallIcons(emblem) {
  try {
    return await renderEmblemIcons(emblem);
  } catch (error) {
    // Publishing continues without install files if the emblem cannot be drawn.
    console.warn('App icons could not be rendered; install files are skipped', error);
    return null;
  }
}

async function prepareFiles(onProgress) {
  const currentSignature = signature();
  if (preparedFiles && preparedSignature === currentSignature) return preparedFiles;
  const workspace = await loadWorkspaceFiles(onProgress);
  const emblem = await selectedEmblem();
  const icons = await renderInstallIcons(emblem);
  preparedFiles = buildPublishFiles(workspace, emblem, $('tagInput').value, { icons });
  preparedSignature = currentSignature;
  return preparedFiles;
}

function updateProgress(id, completed, total) {
  const progress = $(id);
  progress.hidden = false;
  progress.max = Math.max(total, 1);
  progress.value = completed;
}

function renderEmblem(emblem) {
  const parsed = new DOMParser().parseFromString(emblem, 'image/svg+xml');
  if (parsed.querySelector('parsererror')) throw new Error('Invalid SVG emblem.');
  $('brandPreview').replaceChildren(document.importNode(parsed.documentElement, true));
}

async function downloadApp() {
  if (busy) return;
  setBusy(true);
  $('downloadProgress').hidden = false;
  $('downloadProgress').value = 0;
  status('downloadStatus', 'publish.preparing');
  try {
    const files = await prepareFiles((done, total) => updateProgress('downloadProgress', done, total + 2));
    updateProgress('downloadProgress', WORKSPACE_FILES.length + 1, WORKSPACE_FILES.length + 2);
    const blob = createPublishZip(files);
    downloadBlob(blob, 'quantum-reality-toolkit-v1.3.0-onegayunicorn.zip');
    updateProgress('downloadProgress', WORKSPACE_FILES.length + 2, WORKSPACE_FILES.length + 2);
    status('downloadStatus', 'publish.downloaded', 'success', { count: Object.keys(files).length, bytes: blob.size });
  } catch (error) {
    console.error(error);
    status('downloadStatus', 'publish.downloadFailed', 'error', { error: errorMessage(error) });
  } finally {
    setBusy(false);
  }
}

async function syncFiles() {
  if (busy) return;
  setBusy(true);
  status('syncStatus', 'publish.syncing');
  $('syncProgress').hidden = false;
  $('syncProgress').value = 0;
  try {
    const files = await prepareFiles((done, total) => updateProgress('syncProgress', done, total + 8));
    $('githubToken').value = $('githubToken').value.trim();
    const result = await syncToGitHub({
      token: $('githubToken').value,
      branch: $('branchInput').value.trim(),
      message: $('commitInput').value,
      files,
      onProgress: (done, total) => updateProgress('syncProgress', done, total)
    });
    $('githubToken').value = '';
    status('syncStatus', 'publish.synced', 'success', { count: result.count, branch: result.branch, sha: result.sha.slice(0, 12) });
  } catch (error) {
    console.error(error);
    status('syncStatus', 'publish.syncFailed', 'error', { error: errorMessage(error) });
  } finally {
    setBusy(false);
  }
}

async function pagesHost() {
  if (busy) return;
  setBusy(true);
  status('pagesStatus', 'publish.pagesChecking');
  try {
    const result = await enableGithubPages({
      token: $('githubToken').value,
      branch: $('branchInput').value.trim()
    });
    $('githubToken').value = '';
    const url = MAIN_APP_URL;
    status('pagesStatus', result.created ? 'publish.pagesCreated' : 'publish.pagesExisting', 'success', { url });
  } catch (error) {
    console.error(error);
    status('pagesStatus', 'publish.pagesFailed', 'error', { error: errorMessage(error) });
  } finally {
    setBusy(false);
  }
}

async function resetBrand() {
  $('emblemInput').value = '';
  $('tagInput').value = 'onegayunicorn · Ω-TJP-Ω1';
  renderEmblem(defaultEmblem);
  $('brandTag').textContent = $('tagInput').value;
  preparedFiles = null;
  status('downloadStatus', 'publish.brandReset', 'success');
}

async function previewEmblem() {
  try {
    const emblem = await selectedEmblem();
    renderEmblem(emblem);
    preparedFiles = null;
    status('downloadStatus', 'publish.emblemReady', 'success');
  } catch (error) {
    $('emblemInput').value = '';
    status('downloadStatus', 'publish.emblemFailed', 'error', { error: errorMessage(error) });
  }
}

async function init() {
  try {
    await initStandaloneI18n();
    const response = await fetch(new URL('./emblem.svg', import.meta.url));
    if (!response.ok) throw new Error(`Emblem returned ${response.status}`);
    defaultEmblem = sanitizeEmblem(await response.text());
    renderEmblem(defaultEmblem);
    $('downloadAppBtn').addEventListener('click', downloadApp);
    $('syncBtn').addEventListener('click', syncFiles);
    $('pagesBtn').addEventListener('click', pagesHost);
    $('resetBrandBtn').addEventListener('click', resetBrand);
    initInstallCard({ button: $('installBtn'), status: $('installStatus') });
    $('emblemInput').addEventListener('change', previewEmblem);
    $('tagInput').addEventListener('input', () => {
      $('brandTag').textContent = $('tagInput').value || 'onegayunicorn';
      preparedFiles = null;
    });
    $('repoLink').href = REPO_URL;
    $('launchBtn').href = MAIN_APP_URL;
    $('pagesUrl').textContent = MAIN_APP_URL;
    document.documentElement.dataset.appReady = 'true';
  } catch (error) {
    console.error(error);
    status('downloadStatus', 'publish.bootFailed', 'error', { error: errorMessage(error) });
  }
}

init();
