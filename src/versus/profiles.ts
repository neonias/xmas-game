import type { DriverId } from '../driver-options';
import type { VehicleId } from '../vehicle-specs';

/** Weapons every driver can carry. Box weapons come only from weapon boxes. */
export type WeaponId = 'snowball';
export type BoxWeaponId = 'homing' | 'mega-nitro';
export type AbilityId = 'dish-throw' | 'dog-tow' | 'muscle-push' | 'teleport' | 'gavel-throw' | 'flower-seed' | 'ice-queen' | 'forklift';
/** The trap a vehicle leaves behind: oil from engines, dust from the vacuum, a rainbow puddle from the unicorn. */
export type SlickKind = 'oil' | 'dust' | 'rainbow';

export type VehicleStats = {
  topSpeed: number;
  /** Acceleration towards top speed, m/s². */
  accel: number;
  /** 1 = normal steering. */
  grip: number;
  /** Extra top speed while the nitro burns. */
  nitroPower: number;
  /** 0–1: how much of a hit's slowdown is shrugged off. */
  hitResistance: number;
};

/** Every vehicle drives the same for now; the stats are here so they can differ later. */
export const BASE_STATS: VehicleStats = { topSpeed: 25, accel: 12, grip: 1, nitroPower: 7.5, hitResistance: 0 };

export type VersusVehicle = { id: VehicleId; stats: VehicleStats; slick: SlickKind };
export type VersusDriver = {
  id: DriverId;
  defaultVehicle: VehicleId;
  weapons: WeaponId[];
  ability: AbilityId;
  /** Player colour accents in the lobby, as CSS colours. */
  color: string;
};

export const versusDrivers: Record<DriverId, VersusDriver> = {
  janko: { id: 'janko', defaultVehicle: 'scooter', weapons: ['snowball'], ability: 'dog-tow', color: '#4f8fd8' },
  zdenka: { id: 'zdenka', defaultVehicle: 'tractor', weapons: ['snowball'], ability: 'forklift', color: '#d8694f' },
  janka: { id: 'janka', defaultVehicle: 'unicorn', weapons: ['snowball'], ability: 'teleport', color: '#c75fd1' },
  mirka: { id: 'mirka', defaultVehicle: 'vacuum', weapons: ['snowball'], ability: 'muscle-push', color: '#5fb86a' },
  patrik: { id: 'patrik', defaultVehicle: 'scooter', weapons: ['snowball'], ability: 'gavel-throw', color: '#b08a3e' },
  luky: { id: 'luky', defaultVehicle: 'scooter', weapons: ['snowball'], ability: 'flower-seed', color: '#e3a23b' },
  mato: { id: 'mato', defaultVehicle: 'scooter', weapons: ['snowball'], ability: 'ice-queen', color: '#2fb3a6' },
};
export const versusDriverIds = Object.keys(versusDrivers) as DriverId[];

/** Only vehicles with a race profile can be picked; the Fabia and the broom stay out. */
export const versusVehicles: Partial<Record<VehicleId, VersusVehicle>> = {
  scooter: { id: 'scooter', stats: BASE_STATS, slick: 'oil' },
  tractor: { id: 'tractor', stats: BASE_STATS, slick: 'oil' },
  vacuum: { id: 'vacuum', stats: BASE_STATS, slick: 'dust' },
  unicorn: { id: 'unicorn', stats: BASE_STATS, slick: 'rainbow' },
};
export const versusVehicleIds = Object.keys(versusVehicles) as VehicleId[];

export function vehicleProfile(id: VehicleId): VersusVehicle {
  return versusVehicles[id] ?? { id, stats: BASE_STATS, slick: 'oil' };
}
