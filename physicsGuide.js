export const PHYSICS_STEPS = [
  { id: 'system', number: '01', titleKey: 'guide.steps.system.title', bodyKey: 'guide.steps.system.body', equation: 'H = p²/2m + V(x)', link: 'solver' },
  { id: 'state', number: '02', titleKey: 'guide.steps.state.title', bodyKey: 'guide.steps.state.body', equation: 'Hφₙ = Eₙφₙ', link: 'solver' },
  { id: 'evolution', number: '03', titleKey: 'guide.steps.evolution.title', bodyKey: 'guide.steps.evolution.body', equation: 'iℏ ∂ψ/∂t = Hψ', link: 'dynamics' },
  { id: 'measurement', number: '04', titleKey: 'guide.steps.measurement.title', bodyKey: 'guide.steps.measurement.body', equation: 'P(x) = |ψ(x)|²', link: 'dynamics' },
  { id: 'calibration', number: '05', titleKey: 'guide.steps.calibration.title', bodyKey: 'guide.steps.calibration.body', equation: 'real = a·sim + b', link: 'simreal' },
  { id: 'matter', number: '06', titleKey: 'guide.steps.matter.title', bodyKey: 'guide.steps.matter.body', equation: 'Δx·Δp ≥ ℏ/2', link: 'mapper' }
];

export const MATTER_SYSTEMS = [
  { id: 'well', titleKey: 'guide.matter.well.title', bodyKey: 'guide.matter.well.body', evidenceKey: 'guide.matter.well.evidence' },
  { id: 'harmonic', titleKey: 'guide.matter.harmonic.title', bodyKey: 'guide.matter.harmonic.body', evidenceKey: 'guide.matter.harmonic.evidence' },
  { id: 'barrier', titleKey: 'guide.matter.barrier.title', bodyKey: 'guide.matter.barrier.body', evidenceKey: 'guide.matter.barrier.evidence' },
  { id: 'doublewell', titleKey: 'guide.matter.double.title', bodyKey: 'guide.matter.double.body', evidenceKey: 'guide.matter.double.evidence' }
];

export const PHYSICS_LIMITS = [
  'guide.limits.grid',
  'guide.limits.dimensions',
  'guide.limits.decoherence',
  'guide.limits.interpretation'
];

export const REFERENCES = [
  { titleKey: 'guide.references.griffiths.title', detailKey: 'guide.references.griffiths.detail', url: 'https://doi.org/10.1017/9781316995433' },
  { titleKey: 'guide.references.nist.title', detailKey: 'guide.references.nist.detail', url: 'https://physics.nist.gov/cuu/Constants/' },
  { titleKey: 'guide.references.hairer.title', detailKey: 'guide.references.hairer.detail', url: 'https://doi.org/10.1007/978-3-662-05296-9' }
];

export function unitScale(unit) {
  return { m: 1, nm: 1e-9, 'µm': 1e-6 }[unit] ?? 1;
}

export function physicalConstants() {
  return { hbar: 1.054571817e-34, electronMass: 9.1093837015e-31, elementaryCharge: 1.602176634e-19 };
}

export function physicalScaling(calibration, unit, massKg, hbar = 1.054571817e-34) {
  const metresPerUnit = Math.abs(calibration.a) * unitScale(unit);
  if (!(metresPerUnit > 0) || !(massKg > 0)) throw new Error('Positive length and mass scales are required.');
  return {
    metresPerUnit,
    momentumScale: hbar / metresPerUnit,
    energyScale: hbar * hbar / (massKg * metresPerUnit * metresPerUnit),
    timeScale: massKg * metresPerUnit * metresPerUnit / hbar
  };
}

export function convergenceReport(runFiniteDifference, configurations) {
  return configurations.map(configuration => {
    const started = performance.now();
    const result = runFiniteDifference(configuration);
    return { ...configuration, result, durationMs: performance.now() - started };
  });
}
