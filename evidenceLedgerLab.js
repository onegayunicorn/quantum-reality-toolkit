// evidenceLedgerLab.js — UI controller for the shared cross-lab evidence ledger.
import { load, append, verify, list, exportJson, copyReceipt } from './evidenceLedger.js';
import { downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
let toast = () => {};
let current = [];

function short(value, max = 120) {
  const body = typeof value === 'string' ? value : JSON.stringify(value ?? null);
  return body.length > max ? `${body.slice(0, max)}…` : body;
}

function badge(status) {
  const className = status === 'VERIFIED' ? 'pass' : status === 'REJECTED' ? 'fail' : 'pending';
  const span = document.createElement('span');
  span.className = `evidenceBadge ${className}`;
  span.textContent = status;
  return span;
}

function render(filter = '') {
  const wrap = $('ledgerTableWrap');
  if (!wrap) return;
  current = list().filter(record => !filter || [record.module, record.modelType, record.equation, record.status, record.id].join(' ').toLowerCase().includes(filter.toLowerCase()));
  if (!current.length) {
    wrap.textContent = t('evidenceLedger.empty');
    return;
  }
  const table = document.createElement('table');
  const thead = document.createElement('thead');
  const head = document.createElement('tr');
  [t('evidenceLedger.colRecord'), t('evidenceLedger.colModule'), t('evidenceLedger.colModel'), t('evidenceLedger.colResult'), t('evidenceLedger.colStatus'), t('evidenceLedger.colActions')].forEach(label => {
    const th = document.createElement('th'); th.textContent = label; head.appendChild(th);
  });
  thead.appendChild(head); table.appendChild(thead);
  const tbody = document.createElement('tbody');
  current.forEach(record => {
    const row = document.createElement('tr');
    const cells = [
      `${record.id}\n${record.timestampUtc.slice(0, 19)}Z · v${record.version}${record.origin ? ` · ${record.origin}` : ''}`,
      `${record.module}\n${record.equation}`,
      `${record.modelType}\nseed=${short(record.seed, 40)}`,
      short(record.result, 150),
      badge(record.status),
      ''
    ];
    cells.forEach((value, index) => {
      const cell = document.createElement('td');
      if (index === 4) cell.append(value);
      else cell.textContent = value;
      row.appendChild(cell);
    });
    const actions = row.lastElementChild;
    const copy = document.createElement('button');
    copy.type = 'button'; copy.className = 'secondary small'; copy.textContent = t('evidenceLedger.copyReceipt');
    copy.addEventListener('click', async () => {
      const ok = await copyReceipt(record);
      toast(ok ? t('evidenceLedger.copied') : t('evidenceLedger.copyFailed'));
    });
    const check = document.createElement('button');
    check.type = 'button'; check.className = 'secondary small'; check.textContent = t('evidenceLedger.verifyHash');
    check.addEventListener('click', async () => {
      try {
        const result = await verify(record);
        toast(result.ok ? t('evidenceLedger.hashValid') : t('evidenceLedger.hashInvalid'));
      } catch (error) {
        console.error(error); toast(t('app.error'));
      }
    });
    actions.append(copy, check);
    tbody.appendChild(row);
  });
  table.appendChild(tbody); wrap.replaceChildren(table);
}

function downloadJson() {
  downloadBlob(new Blob([exportJson()], { type: 'application/json;charset=utf-8' }), 'qrt-evidence-ledger-v1.3.0.json');
  toast(t('evidenceLedger.downloaded'));
}

export function initEvidenceLedgerLab(notify = () => {}) {
  toast = notify;
  $('ledgerFilter')?.addEventListener('input', event => render(event.target.value));
  $('ledgerDownloadBtn')?.addEventListener('click', downloadJson);
  $('ledgerRefreshBtn')?.addEventListener('click', () => { render(); toast(t('evidenceLedger.refreshed')); });
  $('ledgerSeedBtn')?.addEventListener('click', async () => {
    try {
      await append({
        module: 'evidence-ledger', modelType: 'computation', equation: 'SHA-256(canonical(record))',
        inputs: { purpose: 'seed record' }, seed: 130, result: { records: list().length + 1 },
        uncertainty: { note: 'integrity only' }, status: 'CHECKED'
      });
      render(); toast(t('evidenceLedger.seeded'));
    } catch (error) {
      console.error(error); toast(t('app.error'));
    }
  });
  return load().then(() => render());
}

export { append as recordExperiment, render as renderEvidenceLedger };
