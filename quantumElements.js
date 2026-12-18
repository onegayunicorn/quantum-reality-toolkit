// Educational quantum-element model. Hydrogenic formulas are exact only for
// one-electron systems; Slater screening is an orbital-specific approximation.
export const PLANCK_H = 6.62607015e-34;
export const HBAR = PLANCK_H / (2 * Math.PI);
export const LIGHT_SPEED = 299792458;
export const ELEMENTARY_CHARGE = 1.602176634e-19;
export const RYDBERG_EV = 13.605693122994;
export const BOHR_RADIUS_M = 5.29177210903e-11;

const CORE = {
  He: '1s2', Ne: '1s2 2s2 2p6', Ar: '1s2 2s2 2p6 3s2 3p6',
  Kr: '1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6',
  Xe: '1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6 4d10 5s2 5p6',
  Rn: '1s2 2s2 2p6 3s2 3p6 3d10 4s2 4p6 4d10 4f14 5s2 5p6 5d10 6s2 6p6'
};
const CAPACITY = { s: 2, p: 6, d: 10, f: 14 };
const RANK = { s: 0, p: 1, d: 2, f: 3 };
const AUFBAU = [[1,'s'],[2,'s'],[2,'p'],[3,'s'],[3,'p'],[4,'s'],[3,'d'],[4,'p'],[5,'s'],[4,'d'],[5,'p'],[6,'s'],[4,'f'],[5,'d'],[6,'p'],[7,'s'],[5,'f'],[6,'d'],[7,'p']];
// Slater groups are ordered by their conventional sequence, not by n alone.
const SLATER_GROUPS = [[1,'sp'],[2,'sp'],[3,'sp'],[3,'d'],[4,'sp'],[4,'d'],[4,'f'],[5,'sp'],[5,'d'],[5,'f'],[6,'sp'],[6,'d'],[6,'f'],[7,'sp'],[7,'d'],[7,'f']];
const GROUP_INDEX = new Map(SLATER_GROUPS.map((group, index) => [group.join(':'), index]));

// Z, symbol, name, standard atomic weight or representative isotope mass,
// ground-state configuration, Pauling electronegativity (when established).
// Superheavy configurations are predictions, not measured spectroscopic data.
const DATA = [
[1,'H','Hydrogen',1.008,'1s1',2.20],[2,'He','Helium',4.0026,'1s2',null],
[3,'Li','Lithium',6.94,'[He] 2s1',0.98],[4,'Be','Beryllium',9.0122,'[He] 2s2',1.57],
[5,'B','Boron',10.81,'[He] 2s2 2p1',2.04],[6,'C','Carbon',12.011,'[He] 2s2 2p2',2.55],
[7,'N','Nitrogen',14.007,'[He] 2s2 2p3',3.04],[8,'O','Oxygen',15.999,'[He] 2s2 2p4',3.44],
[9,'F','Fluorine',18.998,'[He] 2s2 2p5',3.98],[10,'Ne','Neon',20.180,'[He] 2s2 2p6',null],
[11,'Na','Sodium',22.990,'[Ne] 3s1',0.93],[12,'Mg','Magnesium',24.305,'[Ne] 3s2',1.31],
[13,'Al','Aluminium',26.982,'[Ne] 3s2 3p1',1.61],[14,'Si','Silicon',28.085,'[Ne] 3s2 3p2',1.90],
[15,'P','Phosphorus',30.974,'[Ne] 3s2 3p3',2.19],[16,'S','Sulfur',32.06,'[Ne] 3s2 3p4',2.58],
[17,'Cl','Chlorine',35.45,'[Ne] 3s2 3p5',3.16],[18,'Ar','Argon',39.948,'[Ne] 3s2 3p6',null],
[19,'K','Potassium',39.098,'[Ar] 4s1',0.82],[20,'Ca','Calcium',40.078,'[Ar] 4s2',1.00],
[21,'Sc','Scandium',44.956,'[Ar] 3d1 4s2',1.36],[22,'Ti','Titanium',47.867,'[Ar] 3d2 4s2',1.54],
[23,'V','Vanadium',50.942,'[Ar] 3d3 4s2',1.63],[24,'Cr','Chromium',51.996,'[Ar] 3d5 4s1',1.66],
[25,'Mn','Manganese',54.938,'[Ar] 3d5 4s2',1.55],[26,'Fe','Iron',55.845,'[Ar] 3d6 4s2',1.83],
[27,'Co','Cobalt',58.933,'[Ar] 3d7 4s2',1.88],[28,'Ni','Nickel',58.693,'[Ar] 3d8 4s2',1.91],
[29,'Cu','Copper',63.546,'[Ar] 3d10 4s1',1.90],[30,'Zn','Zinc',65.38,'[Ar] 3d10 4s2',1.65],
[31,'Ga','Gallium',69.723,'[Ar] 3d10 4s2 4p1',1.81],[32,'Ge','Germanium',72.630,'[Ar] 3d10 4s2 4p2',2.01],
[33,'As','Arsenic',74.922,'[Ar] 3d10 4s2 4p3',2.18],[34,'Se','Selenium',78.971,'[Ar] 3d10 4s2 4p4',2.55],
[35,'Br','Bromine',79.904,'[Ar] 3d10 4s2 4p5',2.96],[36,'Kr','Krypton',83.798,'[Ar] 3d10 4s2 4p6',3.00],
[37,'Rb','Rubidium',85.468,'[Kr] 5s1',0.82],[38,'Sr','Strontium',87.62,'[Kr] 5s2',0.95],
[39,'Y','Yttrium',88.906,'[Kr] 4d1 5s2',1.22],[40,'Zr','Zirconium',91.224,'[Kr] 4d2 5s2',1.33],
[41,'Nb','Niobium',92.906,'[Kr] 4d4 5s1',1.60],[42,'Mo','Molybdenum',95.95,'[Kr] 4d5 5s1',2.16],
[43,'Tc','Technetium',98,'[Kr] 4d5 5s2',1.90],[44,'Ru','Ruthenium',101.07,'[Kr] 4d7 5s1',2.20],
[45,'Rh','Rhodium',102.91,'[Kr] 4d8 5s1',2.28],[46,'Pd','Palladium',106.42,'[Kr] 4d10',2.20],
[47,'Ag','Silver',107.87,'[Kr] 4d10 5s1',1.93],[48,'Cd','Cadmium',112.41,'[Kr] 4d10 5s2',1.69],
[49,'In','Indium',114.82,'[Kr] 4d10 5s2 5p1',1.78],[50,'Sn','Tin',118.71,'[Kr] 4d10 5s2 5p2',1.96],
[51,'Sb','Antimony',121.76,'[Kr] 4d10 5s2 5p3',2.05],[52,'Te','Tellurium',127.60,'[Kr] 4d10 5s2 5p4',2.10],
[53,'I','Iodine',126.90,'[Kr] 4d10 5s2 5p5',2.66],[54,'Xe','Xenon',131.29,'[Kr] 4d10 5s2 5p6',2.60],
[55,'Cs','Caesium',132.91,'[Xe] 6s1',0.79],[56,'Ba','Barium',137.33,'[Xe] 6s2',0.89],
[57,'La','Lanthanum',138.91,'[Xe] 5d1 6s2',1.10],[58,'Ce','Cerium',140.12,'[Xe] 4f1 5d1 6s2',1.12],
[59,'Pr','Praseodymium',140.91,'[Xe] 4f3 6s2',1.13],[60,'Nd','Neodymium',144.24,'[Xe] 4f4 6s2',1.14],
[61,'Pm','Promethium',145,'[Xe] 4f5 6s2',1.13],[62,'Sm','Samarium',150.36,'[Xe] 4f6 6s2',1.17],
[63,'Eu','Europium',151.96,'[Xe] 4f7 6s2',1.20],[64,'Gd','Gadolinium',157.25,'[Xe] 4f7 5d1 6s2',1.20],
[65,'Tb','Terbium',158.93,'[Xe] 4f9 6s2',1.10],[66,'Dy','Dysprosium',162.50,'[Xe] 4f10 6s2',1.22],
[67,'Ho','Holmium',164.93,'[Xe] 4f11 6s2',1.23],[68,'Er','Erbium',167.26,'[Xe] 4f12 6s2',1.24],
[69,'Tm','Thulium',168.93,'[Xe] 4f13 6s2',1.25],[70,'Yb','Ytterbium',173.05,'[Xe] 4f14 6s2',1.10],
[71,'Lu','Lutetium',174.97,'[Xe] 4f14 5d1 6s2',1.27],[72,'Hf','Hafnium',178.49,'[Xe] 4f14 5d2 6s2',1.30],
[73,'Ta','Tantalum',180.95,'[Xe] 4f14 5d3 6s2',1.50],[74,'W','Tungsten',183.84,'[Xe] 4f14 5d4 6s2',2.36],
[75,'Re','Rhenium',186.21,'[Xe] 4f14 5d5 6s2',1.90],[76,'Os','Osmium',190.23,'[Xe] 4f14 5d6 6s2',2.20],
[77,'Ir','Iridium',192.22,'[Xe] 4f14 5d7 6s2',2.20],[78,'Pt','Platinum',195.08,'[Xe] 4f14 5d9 6s1',2.28],
[79,'Au','Gold',196.97,'[Xe] 4f14 5d10 6s1',2.54],[80,'Hg','Mercury',200.59,'[Xe] 4f14 5d10 6s2',2.00],
[81,'Tl','Thallium',204.38,'[Xe] 4f14 5d10 6s2 6p1',1.62],[82,'Pb','Lead',207.2,'[Xe] 4f14 5d10 6s2 6p2',2.33],
[83,'Bi','Bismuth',208.98,'[Xe] 4f14 5d10 6s2 6p3',2.02],[84,'Po','Polonium',209,'[Xe] 4f14 5d10 6s2 6p4',2.00],
[85,'At','Astatine',210,'[Xe] 4f14 5d10 6s2 6p5',2.20],[86,'Rn','Radon',222,'[Xe] 4f14 5d10 6s2 6p6',2.20],
[87,'Fr','Francium',223,'[Rn] 7s1',0.70],[88,'Ra','Radium',226,'[Rn] 7s2',0.90],
[89,'Ac','Actinium',227,'[Rn] 6d1 7s2',1.10],[90,'Th','Thorium',232.04,'[Rn] 6d2 7s2',1.30],
[91,'Pa','Protactinium',231.04,'[Rn] 5f2 6d1 7s2',1.50],[92,'U','Uranium',238.03,'[Rn] 5f3 6d1 7s2',1.38],
[93,'Np','Neptunium',237,'[Rn] 5f4 6d1 7s2',1.36],[94,'Pu','Plutonium',244,'[Rn] 5f6 7s2',1.28],
[95,'Am','Americium',243,'[Rn] 5f7 7s2',1.13],[96,'Cm','Curium',247,'[Rn] 5f7 6d1 7s2',1.28],
[97,'Bk','Berkelium',247,'[Rn] 5f9 7s2',1.30],[98,'Cf','Californium',251,'[Rn] 5f10 7s2',1.30],
[99,'Es','Einsteinium',252,'[Rn] 5f11 7s2',1.30],[100,'Fm','Fermium',257,'[Rn] 5f12 7s2',1.30],
[101,'Md','Mendelevium',258,'[Rn] 5f13 7s2',1.30],[102,'No','Nobelium',259,'[Rn] 5f14 7s2',1.30],
[103,'Lr','Lawrencium',266,'[Rn] 5f14 7s2 7p1',1.30],[104,'Rf','Rutherfordium',267,'[Rn] 5f14 6d2 7s2',null],
[105,'Db','Dubnium',268,'[Rn] 5f14 6d3 7s2',null],[106,'Sg','Seaborgium',269,'[Rn] 5f14 6d4 7s2',null],
[107,'Bh','Bohrium',270,'[Rn] 5f14 6d5 7s2',null],[108,'Hs','Hassium',269,'[Rn] 5f14 6d6 7s2',null],
[109,'Mt','Meitnerium',278,'[Rn] 5f14 6d7 7s2',null],[110,'Ds','Darmstadtium',281,'[Rn] 5f14 6d8 7s2',null],
[111,'Rg','Roentgenium',282,'[Rn] 5f14 6d9 7s2',null],[112,'Cn','Copernicium',285,'[Rn] 5f14 6d10 7s2',null],
[113,'Nh','Nihonium',286,'[Rn] 5f14 6d10 7s2 7p1',null],[114,'Fl','Flerovium',289,'[Rn] 5f14 6d10 7s2 7p2',null],
[115,'Mc','Moscovium',290,'[Rn] 5f14 6d10 7s2 7p3',null],[116,'Lv','Livermorium',293,'[Rn] 5f14 6d10 7s2 7p4',null],
[117,'Ts','Tennessine',294,'[Rn] 5f14 6d10 7s2 7p5',null],[118,'Og','Oganesson',294,'[Rn] 5f14 6d10 7s2 7p6',null]
];

function parseConfiguration(configuration) {
  const expanded = String(configuration).replace(/\[([A-Z][a-z]?)\]/g, (match, core) => {
    if (!CORE[core]) throw new Error(`Unsupported core ${match}`);
    return CORE[core];
  });
  const occupancies = {};
  for (const token of expanded.trim().split(/\s+/)) {
    const match = /^(\d+)([spdf])(\d+)$/.exec(token);
    if (!match) throw new Error(`Invalid orbital token ${token}`);
    const key = `${match[1]}${match[2]}`;
    const count = Number(match[3]);
    if (count < 1 || count > CAPACITY[match[2]]) throw new Error(`Invalid occupancy in ${token}`);
    occupancies[key] = (occupancies[key] || 0) + count;
  }
  for (const [key, count] of Object.entries(occupancies)) {
    if (count > CAPACITY[key.slice(-1)]) throw new Error(`Overfilled subshell ${key}.`);
  }
  return occupancies;
}

function orbitalKey(orbital) {
  const match = /^(\d+)([spdf])$/.exec(String(orbital).trim());
  if (!match) throw new Error('Orbital must look like 1s, 2p, 3d, or 4f.');
  return `${match[1]}${match[2]}`;
}

function slaterGroup(key) {
  const n = Number(key.slice(0, -1)), letter = key.slice(-1);
  return `${n}:${'sp'.includes(letter) ? 'sp' : letter}`;
}

export function slaterShielding(z, occupancies, orbital) {
  if (!Number.isInteger(z) || z < 1) throw new Error('Atomic number must be a positive integer.');
  const key = orbitalKey(orbital);
  if (!occupancies[key]) throw new Error(`No occupied ${key} subshell in this configuration.`);
  const n = Number(key.slice(0, -1)), letter = key.slice(-1), group = slaterGroup(key);
  const targetIndex = GROUP_INDEX.get(group);
  if (targetIndex === undefined) throw new Error(`Unsupported Slater group ${group}.`);
  let shielding = 0;
  const contributions = [];
  for (const [otherKey, rawCount] of Object.entries(occupancies)) {
    const otherN = Number(otherKey.slice(0, -1));
    const otherGroup = slaterGroup(otherKey), otherIndex = GROUP_INDEX.get(otherGroup);
    let count = rawCount;
    if (otherKey === key) count -= 1;
    if (count <= 0) continue;
    let coefficient = 0;
    if ('sp'.includes(letter)) {
      if (otherGroup === group) coefficient = n === 1 ? 0.30 : 0.35;
      else if (otherIndex < targetIndex && otherN === n - 1) coefficient = 0.85;
      else if (otherN <= n - 2) coefficient = 1;
    } else if (otherGroup === group) coefficient = 0.35;
    else if (otherIndex < targetIndex) coefficient = 1;
    if (coefficient) {
      shielding += count * coefficient;
      contributions.push({ orbital: otherKey, electrons: count, coefficient });
    }
  }
  return { zeff: z - shielding, shielding, contributions };
}

function configurationString(occupancies) {
  return Object.entries(occupancies).filter(([, count]) => count > 0)
    .sort(([a], [b]) => Number(a.slice(0,-1)) - Number(b.slice(0,-1)) || RANK[a.slice(-1)] - RANK[b.slice(-1)])
    .map(([key, count]) => `${key}${count}`).join(' ');
}

function ionOccupancies(occupancies, charge, explicitConfiguration = null) {
  if (explicitConfiguration) return parseConfiguration(explicitConfiguration);
  const result = { ...occupancies };
  if (!Number.isInteger(charge)) throw new Error('Charge must be an integer.');
  if (charge > 0) {
    // Conventional approximate cation rule: remove highest n first; within
    // that shell remove p before s. Transition-metal ns is therefore removed
    // before (n-1)d. Explicit configurations can override exceptional cases.
    for (let step = 0; step < charge; step++) {
      const candidates = Object.keys(result).filter(key => result[key] > 0);
      if (!candidates.length) throw new Error('Cannot remove more electrons than are present.');
      candidates.sort((a, b) => Number(b.slice(0,-1)) - Number(a.slice(0,-1)) || RANK[b.slice(-1)] - RANK[a.slice(-1)]);
      const key = candidates[0];
      result[key] -= 1;
      if (!result[key]) delete result[key];
    }
  } else {
    for (let step = 0; step < -charge; step++) {
      const target = AUFBAU.find(([n, letter]) => (result[`${n}${letter}`] || 0) < CAPACITY[letter]);
      if (!target) throw new Error('No supported subshell has capacity for another electron.');
      const key = `${target[0]}${target[1]}`;
      result[key] = (result[key] || 0) + 1;
    }
  }
  return result;
}

export function hydrogenicEnergyEv(n, zeff = 1) {
  if (!Number.isInteger(n) || n < 1) throw new Error('n must be a positive integer.');
  if (!Number.isFinite(zeff) || zeff <= 0) throw new Error('Z_eff must be positive and finite.');
  return -RYDBERG_EV * zeff ** 2 / n ** 2;
}
export function rydbergTransitionEv(initial, final, zeff = 1) {
  if (![initial, final].every(value => Number.isInteger(value) && value > 0)) throw new Error('Levels must be positive integers.');
  // E_initial − E_final: positive for emission, negative for absorption.
  return RYDBERG_EV * zeff ** 2 * (1 / final ** 2 - 1 / initial ** 2);
}
export function rydbergTransitionJ(initial, final, zeff = 1) {
  return rydbergTransitionEv(initial, final, zeff) * ELEMENTARY_CHARGE;
}
export function hydrogenicEnergyJ(n, zeff = 1) {
  return hydrogenicEnergyEv(n, zeff) * ELEMENTARY_CHARGE;
}
export function bohrRadiusM(n, zeff = 1) {
  if (!Number.isInteger(n) || n < 1 || !Number.isFinite(zeff) || zeff <= 0) throw new Error('Invalid level or Z_eff.');
  return BOHR_RADIUS_M * n ** 2 / zeff;
}
export function orbitalAngularMomentum(l) {
  if (!Number.isInteger(l) || l < 0) throw new Error('l must be a non-negative integer.');
  return HBAR * Math.sqrt(l * (l + 1));
}
export function photonEnergyEv(frequencyHz) {
  if (!Number.isFinite(frequencyHz) || frequencyHz < 0) throw new Error('Frequency must be non-negative.');
  return PLANCK_H * frequencyHz / ELEMENTARY_CHARGE;
}
export function photonEnergyJ(frequencyHz) {
  if (!Number.isFinite(frequencyHz) || frequencyHz < 0) throw new Error('Frequency must be non-negative.');
  return PLANCK_H * frequencyHz;
}
export function deBroglieWavelengthM(massKg, velocityMs) {
  if (!Number.isFinite(massKg) || massKg <= 0 || !Number.isFinite(velocityMs) || velocityMs === 0) {
    throw new Error('Mass must be positive and velocity non-zero.');
  }
  return PLANCK_H / (massKg * velocityMs);
}
export function spinMultiplicity(spinSum) {
  if (!Number.isFinite(spinSum) || spinSum < 0) throw new Error('Spin sum must be non-negative.');
  return 2 * spinSum + 1;
}
export function landeGFactor(j, l, s) {
  if (![j, l, s].every(Number.isFinite) || j < 0 || l < 0 || s < 0) throw new Error('Invalid angular-momentum quantum numbers.');
  if (j === 0) return 0;
  return 1 + (j * (j + 1) + s * (s + 1) - l * (l + 1)) / (2 * j * (j + 1));
}
export function transitionWavelengthM(energyEv) {
  if (!Number.isFinite(energyEv) || energyEv <= 0) throw new Error('A positive emitted-photon energy is required.');
  return PLANCK_H * LIGHT_SPEED / (energyEv * ELEMENTARY_CHARGE);
}

export const ELEMENTS = Object.freeze(DATA.map(([atomicNumber, symbol, name, atomicMassU, configuration, electronegativity]) => Object.freeze({
  atomicNumber, symbol, name, atomicMassU, configuration, electronegativity,
  occupancies: Object.freeze(parseConfiguration(configuration)),
  predictedConfiguration: atomicNumber >= 104
})));
const BY_SYMBOL = new Map();
for (const element of ELEMENTS) {
  BY_SYMBOL.set(element.symbol.toLowerCase(), element);
  BY_SYMBOL.set(element.name.toLowerCase(), element);
}

export function getElement(key) {
  const numeric = typeof key === 'number' || /^\d+$/.test(String(key).trim());
  const element = numeric ? ELEMENTS[Number(key) - 1] : BY_SYMBOL.get(String(key).trim().toLowerCase());
  if (!element) throw new Error(`Unknown element: ${key}`);
  return element;
}

export function describeSpecies(symbol, charge = 0, orbital = null, explicitConfiguration = null) {
  const element = getElement(symbol);
  if (!Number.isInteger(charge) || element.atomicNumber - charge < 1) throw new Error('Charge leaves no electrons or is not an integer.');
  const occupancies = charge === 0 && !explicitConfiguration ? { ...element.occupancies } : ionOccupancies(element.occupancies, charge, explicitConfiguration);
  const electronCount = Object.values(occupancies).reduce((sum, count) => sum + count, 0);
  if (electronCount !== element.atomicNumber - charge) throw new Error('Ion electron count does not balance.');
  const occupied = Object.keys(occupancies).filter(key => occupancies[key] > 0);
  occupied.sort((a, b) => Number(b.slice(0,-1)) - Number(a.slice(0,-1)) || RANK[b.slice(-1)] - RANK[a.slice(-1)]);
  const selected = orbital ? orbitalKey(orbital) : occupied[0];
  if (!occupancies[selected]) throw new Error(`${selected} is empty for this species; choose an occupied orbital.`);
  const screening = slaterShielding(element.atomicNumber, occupancies, selected);
  const profile = Object.fromEntries(occupied.map(key => [key, slaterShielding(element.atomicNumber, occupancies, key).zeff]));
  return {
    element: symbol, symbol: element.symbol, name: element.name, atomicNumber: element.atomicNumber,
    charge, formula: charge === 0 ? element.symbol : `${element.symbol}${Math.abs(charge)}${charge > 0 ? '+' : '−'}`,
    electronCount, configuration: configurationString(occupancies), orbital: selected,
    zeff: screening.zeff, shielding: screening.shielding, screeningContributions: screening.contributions,
    zeffByOrbital: profile, predictedConfiguration: element.predictedConfiguration,
    configurationSource: explicitConfiguration ? 'explicit user-supplied configuration' : charge === 0 ? 'reviewed neutral ground-state configuration' : 'derived ion policy approximation',
    model: 'Slater-rule estimate; hydrogenic approximation, not a multi-electron energy calculation'
  };
}

export function calculateElementTransition({ symbol, charge = 0, orbital, initial = 3, final = 2, configuration = null }) {
  const species = describeSpecies(symbol, charge, orbital, configuration);
  const initialMinusFinalEv = rydbergTransitionEv(initial, final, species.zeff);
  const signedDeltaEv = -initialMinusFinalEv; // E_final − E_initial
  const photonEv = Math.abs(signedDeltaEv);
  return {
    species,
    inputs: { initial, final },
    levelsEv: [initial, final].map(n => ({ n, energyEv: hydrogenicEnergyEv(n, species.zeff) })),
    signedDeltaEv,
    energyConvention: 'signedDeltaEv = E_final − E_initial; negative = emission, positive = absorption',
    process: signedDeltaEv < 0 ? 'emission' : signedDeltaEv > 0 ? 'absorption' : 'zero-energy transition',
    photonEv,
    wavelengthM: photonEv > 0 ? transitionWavelengthM(photonEv) : null,
    bohrRadiusM: bohrRadiusM(final, species.zeff),
    uncertainty: {
      type: 'model approximation',
      note: 'Hydrogenic levels with one orbital-specific Slater Z_eff. Electron correlation, spin-orbit coupling, relaxation, relativistic effects, and measured screening are not included.'
    }
  };
}

export function calculateElementSpectrum({ symbol, charge = 0, orbital, final = 1, maxN = 6, configuration = null }) {
  if (!Number.isInteger(final) || final < 1 || !Number.isInteger(maxN) || maxN <= final || maxN > 12) {
    throw new Error('Spectrum requires 1 <= final < maxN <= 12.');
  }
  const species = describeSpecies(symbol, charge, orbital, configuration);
  const levels = Array.from({ length: maxN }, (_, index) => ({
    n: index + 1, energyEv: hydrogenicEnergyEv(index + 1, species.zeff)
  }));
  const transitions = Array.from({ length: maxN - final }, (_, index) => {
    const initial = final + index + 1;
    const result = calculateElementTransition({ symbol, charge, orbital, initial, final, configuration });
    return { initial, final, photonEv: result.photonEv, wavelengthM: result.wavelengthM, process: result.process };
  });
  return { species: { formula: species.formula, orbital: species.orbital, zeff: species.zeff }, levels, transitions };
}

// Historical/symbolic crosswalk only. These associations are explicitly chosen
// for interface exploration and are not derived from atomic physics.
export const SYMBOLIC_CROSSWALK = Object.freeze({
  H: { classical: 'Fire', tria: 'Sulfur', rationale: 'Historical interface association; not a quantum prediction.' },
  C: { classical: 'Earth', tria: 'Salt', rationale: 'Symbolic fixed-body association; not a quantum prediction.' },
  O: { classical: 'Air', tria: 'Mercury', rationale: 'Symbolic active-medium association; not a quantum prediction.' },
  Fe: { classical: 'Earth', tria: 'Salt', rationale: 'Symbolic terrestrial/metal association; not a quantum prediction.' },
  Au: { classical: 'Fire', tria: 'Sulfur', rationale: 'Historical solar/gold association; not a quantum prediction.' },
  Hg: { classical: 'Water', tria: 'Mercury', rationale: 'Name-based historical association; not a quantum prediction.' },
  U: { classical: 'Earth', tria: 'Salt', rationale: 'Symbolic dense-material association; not a quantum prediction.' }
});
export function symbolicMapping(symbol, classical = 'Unassigned', tria = 'Unassigned', rationale = '', usePreset = false) {
  const element = getElement(symbol);
  const preset = SYMBOLIC_CROSSWALK[element.symbol];
  const useHistoricalPreset = usePreset && classical === 'Unassigned' && tria === 'Unassigned' && preset;
  const selectedClassical = useHistoricalPreset ? preset.classical : classical;
  const selectedTria = useHistoricalPreset ? preset.tria : tria;
  const selectedRationale = rationale || (useHistoricalPreset ? preset.rationale : 'User-selected symbolic association; not derived from the quantum calculation.');
  if (!['Fire', 'Air', 'Water', 'Earth', 'Unassigned'].includes(selectedClassical) || !['Sulfur', 'Mercury', 'Salt', 'Unassigned'].includes(selectedTria)) {
    throw new Error('Unknown symbolic mapping value.');
  }
  return { symbol: element.symbol, classical: selectedClassical, tria: selectedTria,
    rationale: String(selectedRationale).slice(0, 240), modelType: 'hypothesis', physicalClaim: false,
    derivation: 'explicit user selection or labeled historical preset; independent of Z_eff and transition energy' };
}

export function validateElementLibrary() {
  const errors = [];
  if (ELEMENTS.length !== 118) errors.push(`Expected 118 elements, found ${ELEMENTS.length}.`);
  for (const element of ELEMENTS) {
    const count = Object.values(element.occupancies).reduce((sum, value) => sum + value, 0);
    if (count !== element.atomicNumber) errors.push(`${element.symbol}: ${count} electrons for Z=${element.atomicNumber}.`);
    for (const orbital of Object.keys(element.occupancies)) {
      try {
        const result = slaterShielding(element.atomicNumber, element.occupancies, orbital);
        if (!Number.isFinite(result.zeff) || result.zeff <= 0) errors.push(`${element.symbol} ${orbital}: non-positive Z_eff ${result.zeff}.`);
      } catch (error) { errors.push(`${element.symbol} ${orbital}: ${error.message}`); }
    }
  }
  const carbon = describeSpecies('C', 0, '2p');
  if (Math.abs(carbon.zeff - 3.25) > 1e-10) errors.push(`Carbon 2p Slater estimate ${carbon.zeff}; expected 3.25.`);
  const hydrogen = calculateElementTransition({ symbol: 'H', charge: 0, orbital: '1s', initial: 3, final: 2 });
  if (Math.abs(hydrogen.photonEv - 1.8896796004158334) > 1e-12 || hydrogen.process !== 'emission' || hydrogen.signedDeltaEv >= 0) errors.push('Hydrogen 3→2 transition mismatch.');
  const iron = describeSpecies('Fe', 2, '3d');
  if (iron.configuration !== '1s2 2s2 2p6 3s2 3p6 3d6') errors.push(`Fe2+ configuration derived as ${iron.configuration}.`);
  return { ok: errors.length === 0, errors };
}
