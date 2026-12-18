const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const COLORS = ['#38d6c4', '#f2b84b', '#79a7ff', '#ef8c8c', '#b99af4', '#77c98d', '#e595c5'];
let charts = {};
let sparkData = { energy: [], calibration: [], noise: [], tests: [] };

export function initDashboard() {
  $('menuToggle').addEventListener('click', toggleMenu);
  $('sidebarOverlay').addEventListener('click', closeMobileMenu);
  window.addEventListener('resize', () => {
    if (window.innerWidth >= 900) closeMobileMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeMobileMenu();
  });
  $('overviewStates').addEventListener('change', () => {
    $('nStates').value = $('overviewStates').value;
    $('nStates').dispatchEvent(new Event('change'));
  });
  $('overviewCodeBtn').addEventListener('click', () => {
    document.querySelector('[data-tab="code"]').click();
  });
  initCharts();
}

export function switchDashboardPage(name) {
  document.dispatchEvent(new CustomEvent('qrt:pagechange', { detail: { name } }));
  document.querySelectorAll('.tab').forEach(button => {
    const active = button.dataset.tab === name;
    button.classList.toggle('active', active);
    if (active) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  document.querySelectorAll('.panel').forEach(panel => {
    const active = panel.id === `panel-${name}`;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
  });
  closeMobileMenu();
  if (name === 'overview') requestAnimationFrame(() => Object.values(charts).forEach(chart => {
    if (typeof chart?.resize === 'function') chart.resize();
  }));
}

function toggleMenu() {
  if (window.innerWidth < 900) {
    const open = document.body.classList.toggle('mobile-menu-open');
    $('menuToggle').setAttribute('aria-expanded', String(open));
    $('sidebarOverlay').hidden = !open;
    if (open) document.querySelector('.nav-item.active')?.focus();
    else $('menuToggle').focus();
  } else {
    const collapsed = document.body.classList.toggle('sidebar-collapsed');
    $('menuToggle').setAttribute('aria-expanded', String(!collapsed));
  }
}

function closeMobileMenu() {
  const wasOpen = document.body.classList.contains('mobile-menu-open');
  document.body.classList.remove('mobile-menu-open');
  $('menuToggle').setAttribute('aria-expanded', String(!document.body.classList.contains('sidebar-collapsed')));
  $('sidebarOverlay').hidden = true;
  if (wasOpen) $('menuToggle').focus();
}

function chartAvailable() {
  return typeof window.Chart === 'function';
}

function initCharts() {
  if (!chartAvailable()) {
    $('overviewWaveFallback').textContent = t('overview.chartUnavailable');
    $('overviewCalFallback').textContent = t('overview.chartUnavailable');
    $('overviewWaveFallback').hidden = false;
    $('overviewCalFallback').hidden = false;
    document.querySelectorAll('.stat-sparkline').forEach(canvas => { canvas.hidden = true; });
    return;
  }
  const Chart = window.Chart;
  Chart.defaults.color = '#91a4b7';
  Chart.defaults.font.family = getComputedStyle(document.documentElement).getPropertyValue('--font');
  Chart.defaults.font.size = 11;
  const grid = 'rgba(145,164,183,.12)';
  const tooltip = { backgroundColor: '#102033', borderColor: '#314458', borderWidth: 1, titleColor: '#e8f0f7', bodyColor: '#b5c3cf' };
  charts.wave = new Chart($('overviewWaveChart'), {
    type: 'line',
    data: { labels: [], datasets: [] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
      interaction: { mode: 'nearest', intersect: false },
      plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8, padding: 14 } }, tooltip },
      scales: {
        x: { title: { display: true, text: t('overview.position') }, grid: { color: grid }, ticks: { maxTicksLimit: 8 } },
        y: { title: { display: true, text: t('overview.density') }, grid: { color: grid }, beginAtZero: true }
      }
    }
  });
  charts.calibration = new Chart($('overviewCalChart'), {
    type: 'scatter',
    data: { datasets: [] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: { duration: 350 },
      plugins: { legend: { position: 'bottom', labels: { usePointStyle: true, boxWidth: 8 } }, tooltip },
      scales: {
        x: { type: 'linear', title: { display: true, text: t('cal.simAxis') }, grid: { color: grid } },
        y: { type: 'linear', title: { display: true, text: t('cal.realAxis') }, grid: { color: grid } }
      }
    }
  });
  const sparkIds = { energy: 'sparkEnergy', calibration: 'sparkCalibration', noise: 'sparkNoise', tests: 'sparkTests' };
  ['energy', 'calibration', 'noise', 'tests'].forEach((name, index) => {
    charts[`spark-${name}`] = new Chart($(sparkIds[name]), {
      type: 'line',
      data: { labels: [], datasets: [{ data: [], borderColor: COLORS[index], backgroundColor: `${COLORS[index]}18`, borderWidth: 1.5, pointRadius: 0, fill: true, tension: .35 }] },
      options: { responsive: true, maintainAspectRatio: false, animation: false, plugins: { legend: { display: false }, tooltip: { enabled: false } }, scales: { x: { display: false }, y: { display: false } }, elements: { line: { borderJoinStyle: 'round' } } }
    });
  });
}

export function updateOverview(solution, selected, calibration, noise, details) {
  const energy = solution.energies[0];
  $('statEnergy').textContent = energy.toFixed(5);
  $('statEnergySub').textContent = t('overview.theory', { value: details.analytic?.[0]?.toFixed(5) ?? '—' });
  $('statCalibration').textContent = Math.abs(calibration.a) < .001 || Math.abs(calibration.a) >= 10000 ? calibration.a.toExponential(3) : calibration.a.toFixed(4);
  $('statCalibrationSub').textContent = t('overview.r2', { value: calibration.r2.toFixed(4) });
  $('statNoise').textContent = Number(noise.strength).toFixed(3);
  $('statNoiseSub').textContent = noise.type;
  $('statusModel').textContent = t(`pot.${details.potential}`);
  $('statusGrid').textContent = String(solution.x.length);
  $('statusStates').textContent = String(solution.energies.length);
  $('overviewDataset').textContent = `${details.potential}_${solution.energies.length}states`;
  $('lastRun').textContent = new Date(details.timestamp).toLocaleString();
  $('duration').textContent = t('overview.seconds', { value: (details.duration / 1000).toFixed(2) });
  $('overviewOutput').textContent = t('overview.output', {
    energy: energy.toFixed(6), states: solution.energies.length, grid: solution.x.length,
    scale: calibration.a.toExponential(4), offset: calibration.b.toExponential(4), norm: details.norm.toFixed(6)
  });
  renderDetails(solution, selected, details);
  updateWaveChart(solution);
  updateCalibrationChart(calibration.points);
  pushSpark('energy', energy);
  pushSpark('calibration', calibration.a);
  pushSpark('noise', Number(noise.strength));
}

function renderDetails(solution, selected, details) {
  const body = $('overviewDetailsBody');
  body.replaceChildren();
  solution.energies.forEach((energy, index) => {
    const row = document.createElement('tr');
    if (index === selected) row.className = 'sel';
    [String(index + 1), energy.toFixed(5), details.observables[index].ex.toFixed(4), details.observables[index].ex2.toFixed(4), details.observables[index].norm.toFixed(4)].forEach(value => {
      const cell = document.createElement('td'); cell.textContent = value; row.appendChild(cell);
    });
    body.appendChild(row);
  });
}

function updateWaveChart(solution) {
  if (!charts.wave) return;
  const stride = Math.max(1, Math.floor(solution.x.length / 160));
  const labels = [], datasets = solution.wavefuncs.map(() => ({ data: [] }));
  for (let i = 0; i < solution.x.length; i += stride) {
    labels.push(solution.x[i].toFixed(2));
    solution.wavefuncs.forEach((psi, state) => datasets[state].data.push(psi[i] * psi[i]));
  }
  datasets.forEach((dataset, index) => Object.assign(dataset, {
    label: t('overview.stateN', { n: index + 1 }), borderColor: COLORS[index % COLORS.length],
    backgroundColor: 'transparent', borderWidth: index === 0 ? 2.5 : 1.5,
    pointRadius: 0, pointHoverRadius: 3, tension: .25, fill: false
  }));
  charts.wave.data.labels = labels;
  charts.wave.data.datasets = datasets;
  charts.wave.update();
}

function updateCalibrationChart(points) {
  if (!charts.calibration || !points.length) return;
  const data = points.filter(point => Number.isFinite(point.sim) && Number.isFinite(point.real)).map(point => ({ x: point.sim, y: point.real }));
  const xs = data.map(point => point.x), ys = data.map(point => point.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const fit = xs.length > 1 && minX !== maxX ? [
    { x: minX, y: charts.calibrationFit?.a * minX + charts.calibrationFit?.b },
    { x: maxX, y: charts.calibrationFit?.a * maxX + charts.calibrationFit?.b }
  ].filter(point => Number.isFinite(point.y)) : [];
  charts.calibration.data.datasets = [
    { label: t('cal.points'), data, backgroundColor: COLORS[0], pointRadius: 5, pointHoverRadius: 7 },
    { label: t('cal.fit'), data: fit, type: 'line', borderColor: COLORS[1], borderDash: [6, 4], borderWidth: 2, pointRadius: 0, fill: false }
  ];
  charts.calibration.update();
}

export function setCalibrationFit(calibration) {
  if (charts.calibration) charts.calibrationFit = calibration;
}

export function updateTestStat(results) {
  const passed = results.filter(result => result.pass).length;
  $('statTests').textContent = `${passed} / ${results.length}`;
  $('statTestsSub').textContent = t('overview.passRate', { value: Math.round(passed / results.length * 100) });
  pushSpark('tests', passed);
}

function pushSpark(name, value) {
  if (!Number.isFinite(value)) return;
  const values = sparkData[name];
  values.push(value);
  if (values.length > 16) values.shift();
  const chart = charts[`spark-${name}`];
  if (!chart) return;
  chart.data.labels = values.map((_, index) => index);
  chart.data.datasets[0].data = values;
  chart.update('none');
}
