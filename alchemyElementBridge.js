// Bridge between the quantum element library and the existing Alchemy engine.
// Quantum outputs, nuclear/stoichiometric calculations, and symbolic mappings
// remain separate so a numerical result never becomes evidence by association.
import { getElement, calculateElementTransition, symbolicMapping } from './quantumElements.js';
import {
  classifyQualities, normalizeTria, transmutationCandidates,
  stoichiometricYield, nuclearBindingEnergy
} from './alchemyEngine.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;

// These vectors are explicit interface encodings selected by the user. They
// are not inferred from atomic number, Z_eff, spectra, or electronegativity.
export const CLASSICAL_VECTORS = Object.freeze({
  Fire: Object.freeze({ hot: 1, wet: -1 }),
  Air: Object.freeze({ hot: 1, wet: 1 }),
  Water: Object.freeze({ hot: -1, wet: 1 }),
  Earth: Object.freeze({ hot: -1, wet: -1 }),
  Unassigned: Object.freeze({ hot: 0, wet: 0 })
});
export const TRIA_VECTORS = Object.freeze({
  Sulfur: Object.freeze([1, 0, 0]),
  Mercury: Object.freeze([0, 1, 0]),
  Salt: Object.freeze([0, 0, 1]),
  Unassigned: Object.freeze([0, 0, 0])
});

export function symbolicVectors(classical = 'Unassigned', tria = 'Unassigned') {
  const quality = CLASSICAL_VECTORS[classical];
  const weights = TRIA_VECTORS[tria];
  if (!quality || !weights) throw new Error('Unknown symbolic mapping value.');
  return { hot: quality.hot, wet: quality.wet, sulfur: weights[0], mercury: weights[1], salt: weights[2] };
}

export function mapElementToAlchemy(options = {}) {
  const {
    symbol, charge = 0, orbital = null, initial = 3, final = 2,
    massNumber, exactAtomicMassU = null, classical = 'Unassigned', tria = 'Unassigned',
    productSymbol = 'Au', reactantMassG = 1, configuration = null
  } = options;
  const element = getElement(symbol);
  const product = getElement(productSymbol);
  if (!Number.isInteger(massNumber) || massNumber < element.atomicNumber) {
    throw new Error('Mass number A must be an integer greater than or equal to the atomic number.');
  }

  // The quantum calculation is deliberately completed before any symbolic
  // engine mapping; there is no data path from Z_eff to a classical element.
  const quantum = calculateElementTransition({ symbol, charge, orbital, initial, final, configuration });
  const mapping = symbolicMapping(symbol, classical, tria);
  const vectors = symbolicVectors(classical, tria);
  const qualities = classifyQualities(vectors.hot, vectors.wet);
  const triaSum = vectors.sulfur + vectors.mercury + vectors.salt;
  const triaEngine = triaSum > 0
    ? normalizeTria(vectors.sulfur, vectors.mercury, vectors.salt)
    : { weights: [0, 0, 0], inputSum: 0, symbolic: true, status: 'unassigned' };

  const pathway = transmutationCandidates(element.atomicNumber, product.atomicNumber);
  const yieldGrams = stoichiometricYield(reactantMassG, element.atomicMassU, product.atomicMassU);
  let nuclear;
  if (exactAtomicMassU === null || exactAtomicMassU === undefined || exactAtomicMassU === '') {
    nuclear = {
      status: 'needs-exact-isotope-mass',
      inputs: { z: element.atomicNumber, a: massNumber, atomicMassU: null },
      result: null,
      uncertainty: { note: t('alchemyElements.bridgeNuclearPending') }
    };
  } else {
    const atomicMassU = Number(exactAtomicMassU);
    if (!Number.isFinite(atomicMassU) || atomicMassU <= 0) throw new Error('Exact isotope mass must be a positive finite number.');
    nuclear = {
      status: 'computed',
      inputs: { z: element.atomicNumber, a: massNumber, atomicMassU },
      result: nuclearBindingEnergy(element.atomicNumber, massNumber, atomicMassU),
      uncertainty: { note: t('alchemyElements.bridgeNuclearReady') }
    };
  }

  return {
    quantum,
    engine: {
      modelType: 'computation',
      nuclear,
      stoichiometry: {
        modelType: 'computation',
        inputs: {
          reactantMassG,
          reactantMolarMassGPerMol: element.atomicMassU,
          productMolarMassGPerMol: product.atomicMassU
        },
        result: yieldGrams,
        uncertainty: { note: t('alchemyElements.bridgeStoichiometryNote') }
      },
      pathway: {
        ...pathway,
        modelType: 'hypothesis',
        physicalClaim: false,
        uncertainty: { note: t('alchemyElements.bridgePathwayNote') }
      },
      product: { symbol: product.symbol, atomicNumber: product.atomicNumber, atomicMassU: product.atomicMassU }
    },
    symbolic: {
      modelType: 'hypothesis',
      physicalClaim: false,
      mapping,
      qualities,
      tria: triaEngine,
      vectors,
      encodingNote: t('alchemyElements.bridgeSymbolicNote')
    },
    equations: [
      { name: 'nuclear_binding', formula: 'Δm = Z·m_H + (A−Z)·m_n − m_atom; E = Δm·931.494 MeV/u', units: 'MeV' },
      { name: 'stoichiometric_yield', formula: 'm_product = m_reactant / M_reactant × M_product', units: 'g' },
      { name: 'symbolic_qualities', formula: 'classifyQualities(hot, wet)', units: 'symbolic' },
      { name: 'tria_prima', formula: 'normalizeTria(S, Hg, Salt)', units: 'symbolic' }
    ]
  };
}
