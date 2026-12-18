import { simulateEvolution, momentumSpectrum, sampleBorn, densityAt, evolutionCsv, observablesCsv } from './dynamics.js';
import { seededRandom } from './solver.js';
import { downloadBlob, createProjectZip } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const fmt = (value, digits = 4) => Number.isFinite(value) ? value.toFixed(digits) : '—';
let getSolution = () => null;
let result = null;
let spectrum = null;
let samples = null;
let running = false;
let heatCanvas, heatContext, heatImage;
let chart = null;
let settingsBound = false;

export function initTimeLab(solutionProvider, notify) {
  getSolution = solutionProvider;
  const notifyError = message => notify(message);
  $('evolveBtn').addEventListener('click', () => runEvolution(notifyError));
  $('timeSlider').addEventListener('input', () => {
    const index = Number($('timeSlider').value);
    $('outTime').textContent = result ? result.times[index].toFixed(2) : '0.00';
    renderFrame();
  });
  $('measureBtn').addEventListener('click', () => {
    try {
      if (!result) throw new Error(t('time.empty'));
      const frame = Number($('timeSlider').value);
      const density = densityAt(result, frame);
      samples = sampleBorn(result.x, density, Number($('sampleCount').value), Number($('randomSeed').value));
      renderHistogram();
      const mean = samples.reduce((sum, value) => sum + value, 0) / samples.length;
      const sd = Math.sqrt(samples.reduce((sum, value) => sum + (value - mean) ** 2, 0) / samples.length);
      $('measurementResult').textContent = t('time.measurementResult', {
        count: samples.length, mean: fmt(mean, 5), sd: fmt(sd, 5), frame: result.times[frame].toFixed(3), seed: $('randomSeed').value
      });
    } catch (error) { notifyError(error.message || t('time.error')); }
  });
  $('exportDataBtn').addEventListener('click', () => {
    try {
      if (!result) throw new Error(t('time.empty'));
      const manifest = JSON.stringify({ format: 'qrt-experiment-v2', created: new Date().toISOString(),
        model: result.potential, initial: result.initial, options: result.options, gridPoints: result.x.length,
        dt: result.dt, maxNormDrift: result.maxNormDrift, method: 'Crank-Nicolson; Dirichlet; hbar=m=1' }, null, 2);
      downloadBlob(createProjectZip({ 'evolution.csv': evolutionCsv(result), 'observables.csv': observablesCsv(result), 'manifest.json': manifest }), 'qrt_time_experiment.zip');
      $('timeStatus').textContent = t('time.exported');
    } catch (error) { notifyError(error.message || t('time.exportError')); }
  });
  $('timeChartFallback').hidden = typeof window.Chart === 'function';
  if (typeof window.Chart === 'function') {
    chart = new window.Chart($('observableChart'), {
      type: 'line', data: { labels: [], datasets: [] },
      options: { responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { position: 'bottom' } },
        scales: { x: { title: { display: true, text: t('time.timeAxis') } }, y: { title: { display: true, text: t('time.observableAxis') } } } }
    });
  }
  heatCanvas = $('heatCanvas'); heatContext = heatCanvas.getContext('2d');
  heatImage = heatContext.createImageData(heatCanvas.width, heatCanvas.height);
  $('heatEmpty').textContent = t('time.empty');
  $('momentumEmpty').textContent = t('time.momentumEmpty');
  $('histogramEmpty').textContent = t('time.histogramEmpty');
  $('timeChartFallback').textContent = t('time.chartUnavailable');
  updateTimeSettings();
}

function updateTimeSettings() {
  const harmonic = $('potentialSel').value === 'harmonic';
  $('packetCentre').value = harmonic ? '-2' : String(-Number($('paramL').value) * .25);
  $('outCentre').textContent = Number($('packetCentre').value).toFixed(2);
  ['packetCentre', 'packetMomentum', 'packetSigma', 'evolutionTime', 'evolutionSteps'].forEach(id => {
    const output = { packetCentre: 'outCentre', packetMomentum: 'outMomentum', packetSigma: 'outSigmaPacket', evolutionTime: 'outDuration', evolutionSteps: 'outSteps' }[id];
    if (!settingsBound) $(id).addEventListener('input', () => { $(output).textContent = Number($(id).value).toFixed(id === 'evolutionSteps' ? 0 : 2); });
    $(output).textContent = Number($(id).value).toFixed(id === 'evolutionSteps' ? 0 : 2);
  });
  settingsBound = true;
}

export function resetTimeLab() {
  result = null; spectrum = null; samples = null;
  $('timeSlider').max = '0'; $('timeSlider').value = '0'; $('outTime').textContent = '0.00';
  $('timeStatus').textContent = t('time.ready');
  $('measurementResult').textContent = t('time.noMeasurement');
  $('heatEmpty').hidden = false; $('heatCanvas').hidden = true;
  $('momentumEmpty').hidden = false; $('momentumCanvas').hidden = true;
  $('histogramEmpty').hidden = false; $('histogramCanvas').hidden = true;
  $('frameObservables').textContent = t('time.noFrame');
  $('heatCaption').textContent = ''; $('momentumCaption').textContent = '';
  $('heatCanvas').getContext('2d').clearRect(0, 0, heatCanvas.width, heatCanvas.height);
  $('momentumCanvas').getContext('2d').clearRect(0, 0, $('momentumCanvas').width, $('momentumCanvas').height);
  $('histogramCanvas').getContext('2d').clearRect(0, 0, $('histogramCanvas').width, $('histogramCanvas').height);
  if (chart) { chart.data.labels = []; chart.data.datasets = []; chart.update('none'); }
  const context = $('observableChart').getContext('2d'); context.clearRect(0, 0, $('observableChart').width, $('observableChart').height);
  updateTimeSettings();
}

async function runEvolution(notify) {
  const solution = getSolution();
  if (!solution || running) { if (!solution) notify(t('time.noSolution')); return; }
  running = true; $('evolveBtn').disabled = true; $('timeStatus').textContent = t('time.running');
  try {
    result = await simulateEvolution(solution, {
      initial: $('initialState').value, x0: Number($('packetCentre').value), p0: Number($('packetMomentum').value),
      sigma: Number($('packetSigma').value), duration: Number($('evolutionTime').value), steps: Number($('evolutionSteps').value)
    }, progress => { $('timeStatus').textContent = t('time.progress', { value: Math.round(progress * 100) }); });
    $('timeSlider').max = String(result.steps); $('timeSlider').value = String(result.steps);
    $('outTime').textContent = result.duration.toFixed(2);
    renderFrame(); renderObservables();
    $('timeStatus').textContent = t('time.complete', { drift: result.maxNormDrift.toExponential(2), frames: result.frames.length });
  } catch (error) {
    console.error(error); result = null; $('timeStatus').textContent = t('time.error'); notify(t('time.error'));
  } finally { running = false; $('evolveBtn').disabled = false; }
}

function renderFrame() {
  if (!result) return;
  const index = Math.min(Number($('timeSlider').value), result.steps);
  const frame = result.frames[index], o = result.observables[index];
  renderHeatmap(index); renderMomentum(index);
  $('frameObservables').textContent = t('time.frameResult', { time: result.times[index].toFixed(3), x: fmt(o.ex), p: fmt(o.ep), uncertainty: fmt(o.uncertainty), norm: fmt(o.norm, 7), energy: fmt(result.energies[index], 6) });
  if (samples) { samples = null; $('measurementResult').textContent = t('time.noMeasurement'); }
}

function renderHeatmap(index) {
  const width = heatCanvas.width, height = heatCanvas.height;
  const densities = result.frames.map((_, frameIndex) => densityAt(result, frameIndex));
  const max = Math.max(...densities.map(density => Math.max(...density)), 1e-12);
  for (let py = 0; py < height; py++) {
    const frameIndex = Math.min(result.steps, Math.floor((height - 1 - py) / height * (result.steps + 1)));
    const density = densities[frameIndex];
    for (let px = 0; px < width; px++) {
      const xIndex = Math.min(result.x.length - 1, Math.floor(px / width * result.x.length));
      const value = Math.min(1, Math.sqrt(density[xIndex] / max));
      const offset = (py * width + px) * 4;
      heatImage.data[offset] = Math.round(8 + 45 * value);
      heatImage.data[offset + 1] = Math.round(20 + 205 * value);
      heatImage.data[offset + 2] = Math.round(34 + 160 * value);
      heatImage.data[offset + 3] = 255;
    }
  }
  heatContext.putImageData(heatImage, 0, 0);
  heatContext.fillStyle = '#f2b84b'; heatContext.fillRect(0, Math.round((1 - index / result.steps) * (height - 1)), width, 2);
  $('heatEmpty').hidden = true; heatCanvas.hidden = false;
  $('heatCaption').textContent = t('time.heatCaption', { time: result.times[index].toFixed(2), duration: result.duration.toFixed(2) });
}

function renderMomentum(index) {
  spectrum = momentumSpectrum(result, index);
  const canvas = $('momentumCanvas'), context = canvas.getContext('2d'), width = canvas.width, height = canvas.height;
  context.clearRect(0, 0, width, height);
  const stride = Math.max(1, Math.floor(spectrum.p.length / 500));
  const points = []; let max = 0;
  for (let i = 0; i < spectrum.p.length; i += stride) { max = Math.max(max, spectrum.density[i]); points.push([spectrum.p[i], spectrum.density[i]]); }
  const pMax = Math.max(...points.map(point => Math.abs(point[0])), 1);
  const X = p => (p + pMax) / (2 * pMax) * (width - 30) + 15;
  const Y = value => height - 20 - value / (max || 1) * (height - 40);
  context.strokeStyle = '#38d6c4'; context.lineWidth = 2; context.beginPath();
  points.forEach((point, i) => { if (i === 0) context.moveTo(X(point[0]), Y(point[1])); else context.lineTo(X(point[0]), Y(point[1])); }); context.stroke();
  context.strokeStyle = '#314458'; context.beginPath(); context.moveTo(15, height - 20); context.lineTo(width - 15, height - 20); context.stroke();
  $('momentumEmpty').hidden = true; canvas.hidden = false;
  $('momentumCaption').textContent = t('time.momentumCaption', { expected: fmt(result.observables[index].ep), fft: fmt(weightedMean(points)), range: fmt(pMax, 2) });
}

function weightedMean(points) {
  const norm = points.reduce((sum, point) => sum + point[1], 0);
  return norm ? points.reduce((sum, point) => sum + point[0] * point[1], 0) / norm : 0;
}

function renderObservables() {
  if (!chart || !result) return;
  const stride = Math.max(1, Math.floor(result.times.length / 160));
  const indices = result.times.map((_, index) => index).filter(index => index % stride === 0 || index === result.steps);
  chart.data.labels = indices.map(index => result.times[index].toFixed(2));
  chart.data.datasets = [
    { label: t('time.xMean'), data: indices.map(index => result.observables[index].ex), borderColor: '#38d6c4', pointRadius: 0, borderWidth: 2 },
    { label: t('time.pMean'), data: indices.map(index => result.observables[index].ep), borderColor: '#f2b84b', pointRadius: 0, borderWidth: 2 },
    { label: t('time.energy'), data: indices.map(index => result.energies[index]), borderColor: '#79a7ff', pointRadius: 0, borderWidth: 1.5, borderDash: [5, 4] }
  ];
  chart.update('none');
}

function renderHistogram() {
  const canvas = $('histogramCanvas'), context = canvas.getContext('2d'), width = canvas.width, height = canvas.height;
  context.clearRect(0, 0, width, height);
  const bins = 32, min = result.x[0], max = result.x[result.x.length - 1], counts = new Float64Array(bins);
  samples.forEach(value => { const index = Math.min(bins - 1, Math.max(0, Math.floor((value - min) / (max - min) * bins))); counts[index]++; });
  const peak = Math.max(...counts, 1), barWidth = (width - 30) / bins;
  counts.forEach((count, index) => {
    context.fillStyle = '#38d6c4'; context.fillRect(15 + index * barWidth + 1, height - 20 - count / peak * (height - 45), barWidth - 2, count / peak * (height - 45));
  });
  context.strokeStyle = '#314458'; context.beginPath(); context.moveTo(15, height - 20); context.lineTo(width - 15, height - 20); context.stroke();
  $('histogramEmpty').hidden = true; canvas.hidden = false;
}

export function currentEvolution() { return result; }
