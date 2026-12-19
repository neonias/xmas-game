import { MathUtils, type Group } from 'three';
import { RAMP_LENGTH } from '../../route';
import type { RaceWorld } from '../entities';
import type { Racer } from '../racer';
import { portalMesh } from '../weapons/art';
import type { AbilityDef } from './ability';

const NEAR = 7;
const JUMP = 35;
const TIMEOUT = 3;
const FADE = 0.6;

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
  icon: '🌀',
  description: 'Vyčaruje dva portály a cez bližší sa prenesie do vzdialenejšieho, asi o 35 metrov ďalej.',
  cooldown: 12,
  canUse(owner, world) {
    const kart = owner.kart;
    return !kart.airborne && exitPoint(owner, world, kart.at + kart.sign * NEAR) !== null;
  },
  start(owner, world) {
    const kart = owner.kart;
    const route = world.track.route;
    const entryAt = kart.at + kart.sign * NEAR;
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
