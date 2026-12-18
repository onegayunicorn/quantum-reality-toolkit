import { createProjectZip } from './projectExport.js';
import { buildPwaFiles } from './pwaExport.js';

export const OWNER = 'onegayunicorn';
export const REPO = 'quantum-reality-toolkit';
export const PAGES_URL = `https://${OWNER}.github.io/${REPO}/`;
export const MAIN_APP_URL = `${PAGES_URL}index.html`;
export const REPO_URL = `https://github.com/${OWNER}/${REPO}`;

// Explicit allow-list: managed runtime files and secrets are never exported.
export const WORKSPACE_FILES = [
  'index.html', 'styles.css', 'main.js', 'dashboard.js', 'solver.js', 'dynamics.js',
  'physicsGuide.js', 'projectExport.js', 'projectFiles.js', 'extendedProjectFiles.js',
  'sha256.js', 'timeLab.js', 'realityBridge.js', 'quantumTunnelling.js',
  'quantumComputing.js', 'fieldLab.js', 'sensorLab.js', 'sensorAnalysis.js',
  'advancedChecks.js', 'stateTransition.js', 'stateTransitionProject.js',
  'controlEngine.js', 'controlLab.js', 'controlProject.js', 'alchemyEngine.js',
  'alchemyLab.js', 'quantumElements.js', 'alchemyElementBridge.js', 'alchemyElementsLab.js', 'analyticsProject.js', 'entanglementEngine.js', 'entanglementLab.js',
  'evidenceGate.js', 'oppositeConstants.js', 'oppositeEngine.js', 'oppositeLab.js',
  'evidenceLedger.js', 'evidenceLedgerLab.js',
  'oppositeProject.js', 'locales/en.json', 'standaloneI18n.js', 'emblem.svg',
  'publish.html', 'publish.css', 'publish.js', 'publisher.js', 'publisherChecks.js', 'publishAvailability.js',
  'installPrompt.js', 'pwaExport.js',
  'bootstrap.js'
];

export async function loadWorkspaceFiles(onProgress) {
  const files = {};
  let cursor = 0;
  let completed = 0;
  const worker = async () => {
    while (cursor < WORKSPACE_FILES.length) {
      const path = WORKSPACE_FILES[cursor++];
      const response = await fetch(new URL(`./${path}`, import.meta.url));
      if (!response.ok) throw new Error(`${path}: HTTP ${response.status}`);
      files[path] = await response.text();
      completed += 1;
      onProgress?.(completed, WORKSPACE_FILES.length);
    }
  };
  await Promise.all(Array.from({ length: 5 }, worker));
  return files;
}

export function cleanTag(value) {
  const tag = String(value ?? '').trim().replace(/[<>\u0000-\u001f]/g, '');
  if (!tag || tag.length > 40) throw new Error('Tag must contain 1–40 characters.');
  return tag;
}

export function sanitizeEmblem(source) {
  if (source.length > 262144) throw new Error('Emblem SVG must be smaller than 256 KB.');
  if (/<(?:script|foreignObject|iframe|object|embed|image|audio|video)\b|\son\w+\s*=|javascript:/i.test(source)) {
    throw new Error('Choose a simple SVG without scripts, event handlers, external media, or JavaScript links.');
  }
  const documentNode = new DOMParser().parseFromString(source, 'image/svg+xml');
  if (documentNode.querySelector('parsererror') || documentNode.documentElement.localName !== 'svg') {
    throw new Error('Choose a valid SVG emblem.');
  }
  documentNode.querySelectorAll('script, foreignObject, iframe, object, embed, image, audio, video').forEach(node => node.remove());
  documentNode.querySelectorAll('*').forEach(node => {
    for (const attribute of [...node.attributes]) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value.trim();
      if (name.startsWith('on') || name === 'style' || name === 'srcdoc' || ((name === 'href' || name === 'src' || name.endsWith(':href')) && !value.startsWith('#'))) {
        node.removeAttribute(attribute.name);
      }
    }
  });
  return new XMLSerializer().serializeToString(documentNode.documentElement);
}

// Platform preview serves index.html and publish.html with runtime-only markup:
// console capture, an i18n preload, and miniapps.ai SDK tags. Exporting that
// markup makes GitHub Pages load a translator with no catalog behind it, so
// the export removes it and keeps the app's own source.
export function stripPlatformMarkup(html) {
  return String(html)
    .replace(/<link\b[^>]*\bhref="_miniapp\/[^"]*"[^>]*>\s*/gi, '')
    .replace(/<script>(?:(?!<\/script>)[\s\S])*?__miniappPreviewInstrumented[\s\S]*?<\/script>\s*/g, '')
    .replace(/<script\s+src="https:\/\/(?:[a-z0-9-]+\.)*miniapps\.ai\/[^"]*"[^>]*><\/script>\s*/gi, '');
}

export function buildPublishFiles(workspace, emblemSvg, tagValue, options = {}) {
  const tag = cleanTag(tagValue);
  const files = { ...workspace, 'emblem.svg': emblemSvg };
  for (const path of Object.keys(files)) {
    if (path.endsWith('.html')) files[path] = stripPlatformMarkup(files[path]);
  }
  files['.nojekyll'] = '';
  files['brand.json'] = JSON.stringify({ tag, emblem: 'emblem.svg', owner: OWNER, repository: REPO, pages: PAGES_URL, mainApp: MAIN_APP_URL, entry: 'index.html' }, null, 2) + '\n';
  files['README.md'] = `# Quantum Reality Toolkit\n\nPublished by **${tag}**.\n\nA local-first reality-model workbench that separates computation, simulation, hypothesis, and evidence.\n\n## What this is\n\nThe toolkit provides quantum solvers, calibration, control labs, entanglement checks, counterfactual validation, a shared evidence ledger, tests, and reproducible exports. The Alchemy panel also maps all 118 chemical elements to orbital-specific Slater screening estimates and hydrogenic transition calculations in JavaScript. These are educational approximations for multi-electron atoms, not measured spectra or a quantum-chemistry/DFT engine. Classical-element and Tria Prima mappings are separate user-selected hypotheses, never physical conclusions derived from quantum outputs. A recorded result is explicitly typed: computation, simulation, hypothesis, or evidence. Hashes prove record integrity, not physical truth.\n\n## Run locally\n\nServe this folder over HTTP (ES modules do not run reliably from file://):\n\n\`\`\`sh\npython3 -m http.server 8000\n\`\`\`\n\nOpen http://localhost:8000/index.html . Chart.js loads from jsDelivr; the toolkit provides a fallback when charts are unavailable.\n\n## GitHub Pages\n\nPublish the repository root from the \`main\` branch, or use the publishing page in the app. The main application entry point is \`index.html\`; launch it at ${MAIN_APP_URL}\n\nNo access token is included in this download. GitHub sync requires a user-supplied fine-grained token with Contents read/write permission.\n\n## Version\n\nFrozen release: \`v1.3.0\`.\n`;
  files['PAGES.md'] = `# Pages publishing\n\n1. Sync the files to ${REPO_URL}.\n2. Open **Settings → Pages**.\n3. Choose **Deploy from a branch**, branch **main**, folder **/(root)**.\n4. Save and wait for the Pages build.\n5. Launch the main app at ${MAIN_APP_URL}\n\nThe repository root also serves \`index.html\` automatically at ${PAGES_URL}. The publishing control panel remains separate at \`publish.html\`. The app's **Enable / check Pages** button can request this configuration through GitHub's API when supplied a token with Pages administration permission. A successful API request does not mean the build has finished.\n`;
  if (options.icons) Object.assign(files, buildPwaFiles(files, options.icons));
  return files;
}

export function createPublishZip(files) {
  return createProjectZip(files);
}

function encodePath(value) {
  return String(value).split('/').map(encodeURIComponent).join('/');
}

function validBranch(branch) {
  return /^[A-Za-z0-9._/-]+$/.test(branch) && !branch.startsWith('/') && !branch.endsWith('/') && !branch.includes('..') && !branch.includes('@{') && !branch.endsWith('.lock');
}

function base64Encode(content) {
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 32768) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 32768));
  }
  return btoa(binary);
}

async function github(path, token, options = {}) {
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
    ...options.headers
  };
  if (options.body) headers['Content-Type'] = 'application/json';
  const response = await fetch(`https://api.github.com${path}`, { ...options, headers });
  const text = await response.text();
  let data = {};
  if (text) {
    try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 200) }; }
  }
  if (!response.ok) {
    const error = new Error(data.message || `GitHub returned HTTP ${response.status}`);
    error.status = response.status;
    throw error;
  }
  return { data, status: response.status };
}

function repoPath(owner, repo, suffix = '') {
  if (!/^[A-Za-z0-9_.-]+$/.test(owner) || !/^[A-Za-z0-9_.-]+$/.test(repo)) throw new Error('Invalid GitHub owner or repository.');
  return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${suffix}`;
}

async function readRef(owner, repo, branch, token) {
  return github(repoPath(owner, repo, `/git/ref/heads/${encodePath(branch)}`), token);
}

export async function syncToGitHub({ token, owner = OWNER, repo = REPO, branch, message, files, onProgress }) {
  if (!token || token.trim().length < 10) throw new Error('Enter a GitHub token before syncing.');
  if (!validBranch(branch)) throw new Error('Enter a valid GitHub branch name.');
  const cleanMessage = String(message ?? '').trim().slice(0, 200);
  if (!cleanMessage) throw new Error('Enter a commit message.');
  const paths = Object.keys(files);
  if (!paths.length) throw new Error('No files are ready to sync.');
  const auth = token.trim();
  const metadata = (await github(repoPath(owner, repo), auth)).data;
  let baseSha;
  let baseTree;
  try {
    baseSha = (await readRef(owner, repo, branch, auth)).data.object.sha;
    baseTree = (await github(repoPath(owner, repo, `/git/commits/${baseSha}`), auth)).data.tree.sha;
  } catch (error) {
    if (error.status !== 404) throw error;
    if (branch !== metadata.default_branch) throw new Error(`The requested branch does not exist. Use the default branch: ${metadata.default_branch}`);
    baseSha = null;
  }
  const entries = [];
  let completed = 0;
  for (const [path, content] of Object.entries(files)) {
    if (path.startsWith('/') || path.includes('..') || path.includes('\\')) throw new Error(`Unsafe export path: ${path}`);
    const blob = (await github(repoPath(owner, repo, '/git/blobs'), auth, {
      method: 'POST', body: JSON.stringify({ content: base64Encode(content), encoding: 'base64' })
    })).data;
    entries.push({ path, mode: '100644', type: 'blob', sha: blob.sha });
    completed += 1;
    onProgress?.(completed, paths.length + 4);
  }
  const tree = (await github(repoPath(owner, repo, '/git/trees'), auth, {
    method: 'POST', body: JSON.stringify({ ...(baseTree ? { base_tree: baseTree } : {}), tree: entries })
  })).data;
  const commit = (await github(repoPath(owner, repo, '/git/commits'), auth, {
    method: 'POST', body: JSON.stringify({ message: cleanMessage, tree: tree.sha, ...(baseSha ? { parents: [baseSha] } : {}) })
  })).data;
  await github(repoPath(owner, repo, baseSha ? `/git/refs/heads/${encodePath(branch)}` : '/git/refs'), auth, {
    method: baseSha ? 'PATCH' : 'POST',
    body: JSON.stringify(baseSha ? { sha: commit.sha, force: false } : { ref: `refs/heads/${branch}`, sha: commit.sha })
  });
  onProgress?.(paths.length + 4, paths.length + 4);
  return { sha: commit.sha, url: commit.html_url, branch, count: paths.length };
}

export async function enableGithubPages({ token, owner = OWNER, repo = REPO, branch }) {
  if (!token || token.trim().length < 10) throw new Error('Enter a GitHub token to enable or check Pages.');
  if (!validBranch(branch)) throw new Error('Enter a valid GitHub branch name.');
  const auth = token.trim();
  try {
    const current = await github(repoPath(owner, repo, '/pages'), auth);
    return { ...current.data, created: false };
  } catch (error) {
    if (error.status !== 404) throw error;
  }
  const created = await github(repoPath(owner, repo, '/pages'), auth, {
    method: 'POST', body: JSON.stringify({ source: { branch, path: '/' } })
  });
  return { ...created.data, created: true };
}
