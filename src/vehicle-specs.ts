export type VehicleId = 'scooter' | 'tractor' | 'fabia' | 'unicorn' | 'vacuum' | 'broom';
// The Fabia and the broomstick are built but not offered for now.
export const vehicleIds: VehicleId[] = ['scooter', 'tractor', 'unicorn', 'vacuum'];

export type VehicleSpec = {
  name: string;
  /** Half the width that hits potholes and trees, and the margin kept from the right verge. */
  halfWidth: number;
  rightMargin: number;
  /** With the dog: extra width and how far the collision centre shifts to the right. */
  sidecar: { halfWidth: number; offset: number; rightMargin: number; topSpeed: number };
  /** Where the driver stands to repair, ahead of and right of the vehicle centre. */
  repair: { ahead: number; right: number };
  /** How far to the right the driver steps when getting off. */
  dismount: number;
  /** What a pothole and a tree do, and how to fix it. */
  damage: { wheel: string; glass: string };
  /** The damaged parts in the accusative: „Oprav …“, „Na … potrebuješ …“. */
  parts: { wheel: string; glass: string };
};

const scooterDamage = {
  wheel: 'Výmol poškodil predné koleso. Zosadni a oprav ho kľúčom.',
  glass: 'Náraz praskol čelné sklo. Zosadni a zalep ho páskou.',
};

export const vehicles: Record<VehicleId, VehicleSpec> = {
  scooter: {
    name: 'Yamaha XMAX',
    parts: { wheel: 'predné koleso', glass: 'čelné sklo' },
    halfWidth: 0.37,
    rightMargin: 0.46,
    sidecar: { halfWidth: 0.74, offset: 0.37, rightMargin: 1.28, topSpeed: 23.5 },
    repair: { ahead: 0.68, right: 0.55 },
    dismount: 1.04,
    damage: scooterDamage,
  },
  tractor: {
    name: 'Traktor',
    parts: { wheel: 'predné koleso', glass: 'masku' },
    halfWidth: 0.82,
    rightMargin: 0.95,
    sidecar: { halfWidth: 0.82, offset: 0, rightMargin: 0.95, topSpeed: 25 },
    repair: { ahead: 1.2, right: 1.15 },
    dismount: 1.45,
    damage: {
      wheel: 'Výmol poškodil predné koleso. Zosadni a oprav ho kľúčom.',
      glass: 'Náraz praskol masku traktora. Zosadni a zalep ju páskou.',
    },
  },
  fabia: {
    name: 'Škoda Fabia',
    parts: { wheel: 'predné koleso', glass: 'čelné sklo' },
    halfWidth: 0.82,
    rightMargin: 0.95,
    sidecar: { halfWidth: 0.82, offset: 0, rightMargin: 0.95, topSpeed: 25 },
    repair: { ahead: 1.55, right: 1.2 },
    dismount: 1.4,
    damage: scooterDamage,
  },
  unicorn: {
    name: 'Jednorožec',
    parts: { wheel: 'kopyto', glass: 'roh' },
    halfWidth: 0.36,
    rightMargin: 0.46,
    sidecar: { halfWidth: 0.36, offset: 0, rightMargin: 0.46, topSpeed: 25 },
    repair: { ahead: 0.9, right: 0.6 },
    dismount: 1.05,
    damage: {
      wheel: 'Jednorožec si vo výmole vyvrtol kopyto. Zosadni a narovnaj ho kľúčom.',
      glass: 'Jednorožec narazil rohom do stromu. Zosadni a zalep mu roh páskou.',
    },
  },
  vacuum: {
    name: 'Vysávač',
    parts: { wheel: 'kolieska', glass: 'kryt' },
    halfWidth: 0.42,
    rightMargin: 0.5,
    sidecar: { halfWidth: 0.42, offset: 0, rightMargin: 0.5, topSpeed: 25 },
    repair: { ahead: 0.8, right: 0.6 },
    dismount: 1.05,
    damage: {
      wheel: 'Výmol ulomil vysávaču kolieska. Zosadni a priskrutkuj ich kľúčom.',
      glass: 'Náraz praskol kryt vysávača. Zosadni a zalep ho páskou.',
    },
  },
  broom: {
    name: 'Metla',
    parts: { wheel: 'prútie', glass: 'metlu' },
    halfWidth: 0.3,
    rightMargin: 0.4,
    sidecar: { halfWidth: 0.3, offset: 0, rightMargin: 0.4, topSpeed: 25 },
    repair: { ahead: 0.8, right: 0.55 },
    dismount: 0.95,
    damage: {
      wheel: 'Výmol rozstrapatil prútie metly. Zosadni a utiahni ho kľúčom.',
      glass: 'Metla narazila do stromu a praskla. Zosadni a zalep ju páskou.',
    },
  },
};

const preference = 'xmas-scooter.vehicle';

export function loadVehiclePreference(): VehicleId {
  try {
    const saved = localStorage.getItem(preference) as VehicleId | null;
    if (saved && vehicleIds.includes(saved)) return saved;
  } catch {
    // The vehicle can still be changed for this session.
  }
  return 'scooter';
}

export function saveVehiclePreference(vehicle: VehicleId) {
  try {
    localStorage.setItem(preference, vehicle);
  } catch {
    // The vehicle remains selected for this session.
  }
}
