// Immutable SI baselines and explicitly counterfactual rule sets.
export const REAL_CONSTANTS = Object.freeze({
  G: 6.67430e-11,
  c: 299792458,
  h: 6.62607015e-34,
  hbar: 1.054571817e-34,
  e: -1.602176634e-19,
  enableRelativisticMassIncrease: true,
  enableQuantumTunnelling: true
});

// These are mathematical perturbations, not a claim about a physical universe.
// c<0 is only a sign convention unless a complete causal model is supplied.
// 1/h_SI has units (J·s)^-1 and cannot replace hbar in Schrödinger's equation.
export const OPPOSITE_CONSTANTS = Object.freeze({
  G: -6.67430e-11,
  c: -299792458,
  h: 1 / 6.62607015e-34,
  hbar: 1 / 1.054571817e-34,
  e: 1.602176634e-19,
  enableRelativisticMassIncrease: false,
  enableQuantumTunnelling: true
});

export function validateConstantSet(config) {
  if (!config || ![config.G, config.c, config.h, config.e].every(Number.isFinite)) throw new Error('Constants must be finite numbers.');
  if (config.c === 0 || config.h === 0) throw new Error('c and h must be nonzero.');
  return Object.freeze({ ...config });
}
