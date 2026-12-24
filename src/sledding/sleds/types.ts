// The sleds of "Sánkovačka z kopca" (plan: SANKOVACKA_PLAN.md). Each sled is its own file in this folder and
// exports a `SledDesign`. Units are metres; the sled's forward is +z (as the game's vehicles, src/vehicles.ts),
// up is +y, and the origin is on the snow under the middle of the sled.
import type { Group, Object3D, Vector3 } from 'three';

export type SledId = 'sankostroj' | 'lopar' | 'vana' | 'kravsky' | 'vozik';

/** 1 (poor) … 5 (best). */
export type SledStats = {
  /** Top speed downhill and behind the dogs. */
  speed: number;
  /** How quickly it picks up speed (pushing off, after a crash). */
  acceleration: number;
  /** How sharply and precisely it turns. */
  steering: number;
  /** Mass: who wins when two sleds bump, and whether it ploughs through a snowman or stops dead. */
  weight: number;
};

export type SledTheme = { winter?: boolean; cartoon?: boolean };

/** What the game needs to animate a built sled. */
export type SledRig = {
  root: Group;
  /** Where the rider sits (hips), in the sled's frame. */
  seat: Vector3;
  /** Where the rider's hands hold on (centre between the hands), and how far apart the hands are. */
  grip: Vector3;
  gripSpread: number;
  /** Front point the dog team's towline is tied to. */
  hitch: Vector3;
  /** Parts that turn with steering (a steering bar, front runners): rotation.y = steer × factor. */
  steering: { node: Object3D; factor: number }[];
  /** Per-frame animation hook: `t` seconds, `speed` m/s, `special` 0–1 while the special ability runs. */
  animate: (t: number, speed: number, special: number) => void;
};

export type SledDesign = {
  id: SledId;
  /** The funny name shown in the menu. */
  name: string;
  /** A one-line Slovak tagline for the selection screen. */
  tagline: string;
  stats: SledStats;
  /** The sled's own trick (button B), with its Slovak name and description. */
  special: { name: string; description: string };
  /** Overall size, for collisions: length along z, width along x. */
  length: number;
  width: number;
  build: (theme?: SledTheme) => SledRig;
};
