// Local classical signal analysis. No sensor values leave the browser.
// Welch PSD: detrend, resample uniformly, Hann window, 50% overlap,
// and one-sided density scaling 2|FFT|^2/(fs*sum(window^2)).

function vectorFor(sample, source) {
  if (source === 'magnetic' || source === 'synthetic') return sample.magnetic || [0, 0, 0];
  return sample.acceleration || [0, 0, 0];
}

function channelValue(sample, source, channel) {
  const vector = vectorFor(sample, source);
  if (channel === 'magnitude') return Math.hypot(...vector);
  const index = { x: 0, y: 1, z: 2 }[channel];
  return index === undefined ? Math.hypot(...vector) : Number(vector[index]) || 0;
}

function interpolate(times, values, target) {
  let low = 0, high = times.length - 1;
  if (target <= times[0]) return values[0];
  if (target >= times[high]) return values[high];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (times[middle] <= target) low = middle; else high = middle;
  }
  const fraction = (target - times[low]) / (times[high] - times[low] || 1);
  return values[low] + fraction * (values[low + 1] - values[low]);
}

function fft(real, imag) {
  const n = real.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [real[i], real[j]] = [real[j], real[i]];
      [imag[i], imag[j]] = [imag[j], imag[i]];
    }
  }
  for (let length = 2; length <= n; length <<= 1) {
    const angle = -2 * Math.PI / length;
    const wRe = Math.cos(angle), wIm = Math.sin(angle);
    for (let start = 0; start < n; start += length) {
      let curRe = 1, curIm = 0;
      for (let j = 0; j < length / 2; j++) {
        const a = start + j, b = a + length / 2;
        const productRe = curRe * real[b] - curIm * imag[b];
        const productIm = curRe * imag[b] + curIm * real[b];
        real[b] = real[a] - productRe; imag[b] = imag[a] - productIm;
        real[a] += productRe; imag[a] += productIm;
        const nextRe = curRe * wRe - curIm * wIm;
        curIm = curRe * wIm + curIm * wRe; curRe = nextRe;
      }
    }
  }
}

export function welchSpectrum(samples, options = {}) {
  const channel = options.channel || 'magnitude';
  const source = options.source || samples?.[0]?.source || 'motion';
  if (!Array.isArray(samples) || samples.length < 16) throw new Error('Record at least 16 timestamped samples first.');
  const clean = samples.filter(sample => Number.isFinite(sample.wallTime) && Number.isFinite(sample.time));
  if (clean.length < 16) throw new Error('The recording needs valid timestamps.');
  const times = clean.map(sample => sample.wallTime);
  const values = clean.map(sample => channelValue(sample, source, channel));
  const duration = times[times.length - 1] - times[0];
  if (!(duration > 0)) throw new Error('The recording needs a positive duration.');
  const measuredRate = (clean.length - 1) / duration;
  if (!(measuredRate > 0) || !Number.isFinite(measuredRate)) throw new Error('The recording has an invalid sampling rate.');
  const targetRate = Math.min(120, measuredRate);
  const count = Math.max(16, Math.min(1024, Math.floor(duration * targetRate) + 1));
  const sampleRate = (count - 1) / duration;
  const uniformTimes = Array.from({ length: count }, (_, i) => times[0] + duration * i / (count - 1));
  const uniform = uniformTimes.map(time => interpolate(times, values, time));
  const mean = uniform.reduce((sum, value) => sum + value, 0) / count;
  const detrended = uniform.map(value => value - mean);
  let segmentSize = 256;
  while (segmentSize > count) segmentSize >>= 1;
  segmentSize = Math.max(16, 2 ** Math.floor(Math.log2(segmentSize)));
  const window = Array.from({ length: segmentSize }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (segmentSize - 1)));
  const windowPower = window.reduce((sum, value) => sum + value * value, 0);
  const bins = segmentSize / 2 + 1;
  const density = new Float64Array(bins);
  let segments = 0;
  for (let start = 0; start + segmentSize <= count; start += segmentSize / 2) {
    const real = new Float64Array(segmentSize), imag = new Float64Array(segmentSize);
    for (let i = 0; i < segmentSize; i++) real[i] = detrended[start + i] * window[i];
    fft(real, imag);
    for (let k = 0; k < bins; k++) {
      const scale = k === 0 || k === segmentSize / 2 ? 1 : 2;
      density[k] += scale * (real[k] ** 2 + imag[k] ** 2) / (sampleRate * windowPower);
    }
    segments++;
  }
  if (!segments) throw new Error('Not enough samples for a Welch segment.');
  for (let k = 0; k < bins; k++) density[k] /= segments;
  const frequency = Float64Array.from({ length: bins }, (_, k) => k * sampleRate / segmentSize);
  let peakIndex = 1, peakDensity = 0;
  for (let k = 1; k < bins; k++) if (density[k] > peakDensity) { peakDensity = density[k]; peakIndex = k; }
  const rms = Math.sqrt(detrended.reduce((sum, value) => sum + value * value, 0) / count);
  const units = source === 'motion' ? 'm/s²' : 'µT';
  return { frequency, density, sampleRate,
    segmentSize, segments, peakFrequency: frequency[peakIndex], peakDensity, rms, units,
    count, duration, channel, source, mean };
}

export function spectrumCsv(spectrum) {
  const rows = ['frequency_hz,psd_per_hz'];
  for (let i = 0; i < spectrum.frequency.length; i++) rows.push([spectrum.frequency[i], spectrum.density[i]].join(','));
  return rows.join('\n');
}
