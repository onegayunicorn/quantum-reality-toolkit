// Device sensors provide classical inputs, never direct quantum measurements.
// Model: q'' + 2*zeta*omega*q' + omega^2*q = coupling*s(t)*sin(0.7*t).
// s(t) is acceleration, rotation, or magnetic-field magnitude in native units.
import { welchSpectrum, spectrumCsv } from './sensorAnalysis.js';
import { createProjectZip, downloadBlob } from './projectExport.js';

const $ = id => document.getElementById(id);
const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
let active = false, frame = 0, lastTime = 0, syntheticTimer = 0, magneticSensor = null;
let model = freshModel();
let latestSpectrum = null;
const history = [];

function freshModel() {
  return { q: 0, v: 0, acceleration: [0, 0, 0], rotation: [0, 0, 0], magnetic: [0, 0, 0], time: 0 };
}

export function sensorResponse(state, input, dt, options = {}) {
  const omega = options.omega ?? 2.4, damping = options.damping ?? .16, coupling = options.coupling ?? .35;
  const step = Math.max(0, Math.min(.05, dt));
  const acceleration = Math.hypot(...(input.acceleration || [0, 0, 0]));
  const rotation = Math.hypot(...(input.rotation || [0, 0, 0]));
  const magnetic = Math.hypot(...(input.magnetic || [0, 0, 0]));
  const source = input.source || 'motion';
  const signal = source === 'motion' ? acceleration + .15 * rotation : magnetic;
  const drive = coupling * signal * Math.sin(input.time * .7);
  const nextV = state.v + (drive - 2 * damping * omega * state.v - omega * omega * state.q) * step;
  const nextQ = state.q + nextV * step;
  return { ...state, q: nextQ, v: nextV, drive, signal,
    acceleration: input.acceleration || state.acceleration || [0, 0, 0],
    rotation: input.rotation || state.rotation || [0, 0, 0],
    magnetic: input.magnetic || state.magnetic || [0, 0, 0],
    accelerationMagnitude: acceleration, rotationMagnitude: rotation, magneticMagnitude: magnetic,
    time: state.time + step };
}

export function initSensorLab(load = () => null, save = () => {}) {
  const saved = load();
  if (saved && typeof saved === 'object') {
    if (['motion', 'magnetic', 'synthetic'].includes(saved.source)) $('sensorSource').value = saved.source;
    ['sensorFrequency', 'sensorDamping', 'sensorCoupling'].forEach(id => {
      const value = Number(saved[id]);
      if (Number.isFinite(value)) $(id).value = String(Math.max(Number($(id).min), Math.min(Number($(id).max), value)));
    });
    if (['magnitude', 'x', 'y', 'z'].includes(saved.channel)) $('sensorChannel').value = saved.channel;
  }
  const persist = () => save({ source: source(), channel: $('sensorChannel').value,
    sensorFrequency: Number($('sensorFrequency').value), sensorDamping: Number($('sensorDamping').value), sensorCoupling: Number($('sensorCoupling').value) });
  $('sensorSource').addEventListener('change', persist);
  $('sensorChannel').addEventListener('change', persist);
  ['sensorFrequency', 'sensorDamping', 'sensorCoupling'].forEach(id => $(id).addEventListener('change', persist));
  document.addEventListener('qrt:pagechange', event => { if (active && event.detail.name !== 'sensors') stopSensors(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && active) stopSensors(); });
  [['sensorFrequency', 'sensorFrequencyOut'], ['sensorDamping', 'sensorDampingOut'], ['sensorCoupling', 'sensorCouplingOut']].forEach(([id, output]) => {
    const update = () => { $(output).textContent = Number($(id).value).toFixed(2); };
    $(id).addEventListener('input', update); update();
  });
  $('sensorStartBtn').addEventListener('click', toggleSensors);
  $('sensorSource').addEventListener('change', () => { if (active) stopSensors(); resetRecording(); updateAvailability(); });
  $('sensorResetBtn').addEventListener('click', resetRecording);
  $('sensorExportBtn').addEventListener('click', exportSensors);
  $('sensorAnalyzeBtn').addEventListener('click', analyzeRecording);
  $('sensorStartBtn').textContent = t('sensor.start');
  updateAvailability();
  drawSensor();
}

function source() { return $('sensorSource').value; }

function updateAvailability() {
  const selected = source();
  const supported = selected === 'synthetic' || (selected === 'motion' && 'DeviceMotionEvent' in window) ||
    (selected === 'magnetic' && typeof window.Magnetometer === 'function');
  $('sensorStartBtn').disabled = !supported;
  $('sensorStatus').textContent = supported ? t('sensor.ready') : t(`sensor.unsupported.${selected}`);
}

async function toggleSensors() {
  if (active) { stopSensors(); return; }
  try {
    const selected = source();
    if (selected === 'motion' && typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
      const permission = await DeviceMotionEvent.requestPermission();
      if (permission !== 'granted') throw new Error(t('sensor.denied'));
    }
    if (selected === 'motion') window.addEventListener('devicemotion', onMotion);
    if (selected === 'magnetic') {
      magneticSensor = new window.Magnetometer({ frequency: 30 });
      magneticSensor.addEventListener('reading', onMagnetic);
      magneticSensor.addEventListener('error', event => {
        stopSensors(); $('sensorStatus').textContent = event.error?.message || t('sensor.sensorError');
      });
      magneticSensor.start();
    }
    active = true; lastTime = performance.now(); latestSpectrum = null;
    $('sensorStartBtn').textContent = t('sensor.stop'); $('sensorStatus').textContent = t('sensor.listening');
    if (selected === 'synthetic') {
      syntheticTimer = window.setInterval(() => {
        const time = model.time;
        model.magnetic = [0, 0, 45 + 2 * Math.sin(time * 2 * Math.PI * 3) + .5 * Math.sin(time * 2 * Math.PI * 7)];
      }, 50);
    }
    frame = requestAnimationFrame(tick);
  } catch (error) { stopSensors(); $('sensorStatus').textContent = error.message || t('sensor.error'); }
}

function onMotion(event) {
  const acceleration = event.accelerationIncludingGravity || event.acceleration || {};
  const rotation = event.rotationRate || {};
  model.acceleration = [Number(acceleration.x) || 0, Number(acceleration.y) || 0, Number(acceleration.z) || 0];
  model.rotation = [Number(rotation.alpha) || 0, Number(rotation.beta) || 0, Number(rotation.gamma) || 0];
}

function onMagnetic() {
  if (!magneticSensor) return;
  model.magnetic = [Number(magneticSensor.x) || 0, Number(magneticSensor.y) || 0, Number(magneticSensor.z) || 0];
}

function tick(now) {
  if (!active) return;
  const dt = Math.min(.05, (now - lastTime) / 1000 || .016); lastTime = now;
  model = sensorResponse(model, { ...model, source: source(), time: model.time }, dt,
    { omega: Number($('sensorFrequency').value), damping: Number($('sensorDamping').value), coupling: Number($('sensorCoupling').value) });
  const wallTime = now / 1000;
  history.push({ time: model.time, wallTime, q: model.q, drive: model.drive, source: source(),
    acceleration: [...model.acceleration], rotation: [...model.rotation], magnetic: [...model.magnetic] });
  if (history.length > 2400) history.shift();
  const signal = source() === 'motion' ? model.acceleration : model.magnetic;
  $('sensorReading').textContent = t('sensor.reading', { x: signal[0].toFixed(3), y: signal[1].toFixed(3), z: signal[2].toFixed(3),
    q: model.q.toFixed(4), v: model.v.toFixed(4), drive: model.drive.toFixed(4), samples: history.length, unit: source() === 'motion' ? 'm/s²' : 'µT' });
  $('sensorEquation').textContent = t('sensor.equationResult', { q: model.q.toFixed(4), v: model.v.toFixed(4), drive: model.drive.toFixed(4), omega: Number($('sensorFrequency').value).toFixed(2) });
  drawSensor(); frame = requestAnimationFrame(tick);
}

function stopSensors() {
  active = false; cancelAnimationFrame(frame); clearInterval(syntheticTimer);
  if (magneticSensor) { magneticSensor.stop(); magneticSensor = null; }
  window.removeEventListener('devicemotion', onMotion);
  $('sensorStartBtn').textContent = t('sensor.start'); $('sensorStatus').textContent = t('sensor.stopped');
}

function resetRecording() {
  model = freshModel(); history.length = 0; latestSpectrum = null;
  $('sensorReading').textContent = ''; $('sensorEquation').textContent = t('sensor.waiting'); $('sensorAnalysis').textContent = '';
  drawSensor(); $('sensorSpectrumCanvas').getContext('2d').clearRect(0, 0, $('sensorSpectrumCanvas').width, $('sensorSpectrumCanvas').height);
}

function drawSensor() {
  const canvas = $('sensorCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(35, H / 2); ctx.lineTo(W - 15, H / 2); ctx.stroke();
  if (!history.length) { ctx.fillStyle = '#91a4b7'; ctx.font = '13px monospace'; ctx.fillText(t('sensor.noData'), 45, 35); return; }
  const peak = Math.max(...history.map(item => Math.abs(item.q)), .001);
  ctx.strokeStyle = '#38d6c4'; ctx.lineWidth = 2; ctx.beginPath();
  history.forEach((item, i) => { const x = 35 + i / Math.max(1, history.length - 1) * (W - 50), y = H / 2 - item.q / peak * (H * .4); if (!i) ctx.moveTo(x, y); else ctx.lineTo(x, y); }); ctx.stroke();
  ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace'; ctx.fillText('q(t)', 12, 20); ctx.fillText('time →', W - 70, H - 10);
}

function analyzeRecording() {
  try {
    latestSpectrum = welchSpectrum(history, { source: source(), channel: $('sensorChannel').value });
    drawSpectrum(latestSpectrum);
    $('sensorAnalysis').textContent = t('sensor.analysisResult', { samples: latestSpectrum.count,
      rate: latestSpectrum.sampleRate.toFixed(2), peak: latestSpectrum.peakFrequency.toFixed(3),
      density: latestSpectrum.peakDensity.toExponential(3), rms: latestSpectrum.rms.toFixed(4), unit: latestSpectrum.units,
      segments: latestSpectrum.segments });
  } catch (error) { $('sensorAnalysis').textContent = error.message; }
}

function drawSpectrum(spectrum) {
  const canvas = $('sensorSpectrumCanvas'), ctx = canvas.getContext('2d'), W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H); ctx.strokeStyle = '#314458'; ctx.beginPath(); ctx.moveTo(45, H - 30); ctx.lineTo(W - 15, H - 30); ctx.moveTo(45, 15); ctx.lineTo(45, H - 30); ctx.stroke();
  const maxFrequency = spectrum.frequency[spectrum.frequency.length - 1] || 1;
  const positive = Array.from(spectrum.density).filter((_, index) => index > 0 && Number.isFinite(spectrum.density[index]) && spectrum.density[index] > 0);
  const minDensity = Math.min(...positive, 1e-30), maxDensity = Math.max(...positive, minDensity * 10);
  const X = frequency => 45 + frequency / maxFrequency * (W - 60);
  const Y = density => H - 30 - (Math.log10(Math.max(density, minDensity)) - Math.log10(minDensity)) / (Math.log10(maxDensity) - Math.log10(minDensity) || 1) * (H - 50);
  ctx.strokeStyle = '#38d6c4'; ctx.lineWidth = 2; ctx.beginPath(); let started = false;
  for (let i = 1; i < spectrum.frequency.length; i++) {
    const x = X(spectrum.frequency[i]), y = Y(spectrum.density[i]);
    if (!started) { ctx.moveTo(x, y); started = true; } else ctx.lineTo(x, y);
  }
  ctx.stroke(); ctx.fillStyle = '#91a4b7'; ctx.font = '12px monospace';
  ctx.fillText(`0–${maxFrequency.toFixed(1)} Hz`, W - 110, H - 9); ctx.fillText('log PSD', 8, 25);
}

async function exportSensors() {
  if (!history.length) { $('sensorStatus').textContent = t('sensor.noData'); return; }
  try {
    const rows = ['time_s,wall_time_s,classical_q,drive,source,ax,ay,az,rx,ry,rz,bx,by,bz'];
    history.forEach(item => rows.push([item.time, item.wallTime, item.q, item.drive, item.source,
      ...item.acceleration, ...item.rotation, ...item.magnetic].join(',')));
    const files = { 'sensor_response.csv': rows.join('\n'), 'sensor_notice.txt': t('sensor.exportNotice') };
    if (latestSpectrum) {
      files['welch_psd.csv'] = spectrumCsv(latestSpectrum);
      files['analysis.json'] = JSON.stringify({ ...latestSpectrum, frequency: Array.from(latestSpectrum.frequency), density: Array.from(latestSpectrum.density) }, null, 2);
    }
    downloadBlob(createProjectZip(files), 'qrt_classical_sensor_response.zip');
    $('sensorStatus').textContent = t('sensor.exported');
  } catch (error) { $('sensorStatus').textContent = error.message || t('sensor.error'); }
}
