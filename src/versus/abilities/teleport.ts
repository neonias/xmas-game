import { MathUtils, type Group } from 'three';
import { RAMP_LENGTH } from '../../route';
import type { RaceWorld } from '../entities';
import type { Racer } from '../racer';
import { portalMesh } from '../weapons/art';
import type { AbilityDef } from './ability';

/** The entry portal opens about this long ahead of Janka at her speed, so both players can see it coming… */
const LEAD = 1.3;
/** …but never nearer or farther than this. */
const NEAR_MIN = 18;
const NEAR_MAX = 32;
/** Close to the finish, the old short distance. */
const NEAR_FALLBACK = 7;
const JUMP = 35;
const TIMEOUT = 5;
const FADE = 0.6;

/** Where the entry portal opens: well ahead of the kart, or close in when the finish is near. */
function entryPoint(owner: Racer, world: RaceWorld) {
  const kart = owner.kart;
  const near = MathUtils.clamp(kart.speed * LEAD, NEAR_MIN, NEAR_MAX);
  for (const distance of [near, NEAR_MIN, NEAR_FALLBACK]) {
    const entry = kart.at + kart.sign * distance;
    if (exitPoint(owner, world, entry) !== null) return entry;
  }
  return null;
}

/** The farthest safe spot about `JUMP` metres past the entry portal: not in a stream, a pothole or a tree, nor past the finish. */
function exitPoint(owner: Racer, world: RaceWorld, entry: number) {
  const { track } = world;
  const sign = owner.kart.sign;
  const safe = (at: number) => {
    if ((track.finish - at) * sign < 6) return false;
    if (track.route.moats.some((moat) => Math.abs(at - moat.at) < moat.gap / 2 + RAMP_LENGTH + 3)) return false;
    return !track.hazards.some((hazard) => Math.abs(at - hazard.at) < 4);
  };
  for (const distance of [JUMP, ...Array.from({ length: 20 }, (_, i) => JUMP - 1 - i), JUMP + 3, JUMP + 6]) {
    const at = entry + sign * distance;
    if (safe(at)) return at;
  }
  return null;
}

/** Janka conjures two portals at once and drives through the near one to come out of the far one. */
export const teleport: AbilityDef = {
  id: 'teleport',
  name: 'Teleport',
  icon: 'ab-teleport',
  description: 'Vyčaruje dva portály, bližší asi 20 – 30 metrov pred sebou, a cez neho sa prenesie do vzdialenejšieho, o 35 metrov ďalej.',
  cooldown: 12,
  canUse(owner, world) {
    const kart = owner.kart;
    return !kart.airborne && entryPoint(owner, world) !== null;
  },
  start(owner, world) {
    const kart = owner.kart;
    const route = world.track.route;
    const entryAt = entryPoint(owner, world) ?? kart.at + kart.sign * NEAR_FALLBACK;
    const exitAt = exitPoint(owner, world, entryAt) ?? entryAt;
    const lane = kart.lane;
    const portals = [entryAt, exitAt].map((at) => {
      const { holder, ring } = portalMesh();
      const point = route.coord(at, kart.clampLane(at, lane));
      holder.position.copy(point.position);
      holder.rotation.y = point.yaw;
      holder.scale.setScalar(0.001);
      world.effects.add(holder);
      return { holder, ring };
    });
    world.sound('teleport', owner);
    world.announce('teleport');
    let time = 0;
    let warped: number | null = null;
    const done = () => portals.forEach(({ holder }) => holder.removeFromParent());
    const scale = (holder: Group, value: number) => holder.scale.setScalar(Math.max(0.001, value));

    return {
      get remaining() {
        return warped === null ? 1 : 1 - Math.min(1, warped / FADE);
      },
      update(dt) {
        time += dt;
        for (const { ring } of portals) ring.rotation.z += dt * 3;
        if (warped === null) {
          const grow = MathUtils.smoothstep(time, 0, 0.25);
          for (const { holder } of portals) scale(holder, grow);
          if ((kart.at - entryAt) * kart.sign >= 0) {
            kart.warpTo(exitAt + kart.sign * 0.6, lane);
            owner.snapCamera = true;
            warped = 0;
            world.screen(owner, 'flash', 0.45);
            world.sound('teleport', owner);
          } else if (time > TIMEOUT) {
            done();
            return false;
          }
          return true;
        }
        warped += dt;
        for (const { holder } of portals) scale(holder, 1 - warped / FADE);
        if (warped >= FADE) {
          done();
          return false;
        }
        return true;
      },
      cancel() {
        done();
        time = TIMEOUT + 1;
      },
    };
  },
};
