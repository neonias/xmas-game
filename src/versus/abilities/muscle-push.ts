import { MathUtils, Vector3 } from 'three';
import type { OnFoot } from '../../ride';
import type { AbilityDef } from './ability';

const HOP = 0.45;
const PUSH = 5;
const BACK = 0.45;

/** Mirka bulks up, hops off and runs, pushing her vehicle faster than it drives; slicks do not stop her. */
export const musclePush: AbilityDef = {
  id: 'muscle-push',
  name: 'Svalová sila',
  icon: 'ab-muscle',
  description: 'Nafúkne svaly, zoskočí a 5 sekúnd tlačí vozidlo rýchlejšie. Kaluže jej neublížia.',
  cooldown: 11,
  canUse(owner) {
    return !owner.kart.airborne;
  },
  start(owner, world) {
    const rig = owner.rig;
    const driver = rig.driver;
    const bounds = rig.bounds;
    const seat = rig.vehicle.seat.clone();
    const behind = new Vector3(0, 0, bounds.min.z - 0.42);
    const handHeight = Math.min(1.02, Math.max(0.7, bounds.max.y * 0.8));
    const foot: OnFoot = {
      mode: 'walking',
      at: 0,
      lane: 0,
      facing: 0,
      pace: 0,
      stride: 0,
      transition: 1,
      fromAt: 0,
      fromLane: 0,
      fromFacing: 0,
    };
    let time = 0;
    let pushing = false;
    world.sound('muscle', owner);

    const grabRear = () => {
      driver.updateMatrixWorld(true);
      for (const [side, x] of [['right', -0.24], ['left', 0.24]] as const) {
        const grip = rig.body.localToWorld(new Vector3(x, handHeight, bounds.min.z + 0.12));
        driver.reach(side, driver.worldToLocal(grip), new Vector3(0, 0, 1));
      }
    };

    rig.customPose = (dt) => {
      const kart = owner.kart;
      if (time < HOP) {
        const k = MathUtils.smoothstep(time / HOP, 0, 1);
        driver.position.lerpVectors(seat, behind, k);
        driver.position.y += Math.sin(Math.PI * k) * 0.55;
        driver.rotation.set(0, 0, 0);
        foot.pace = 0;
        driver.pose(dt, foot, null, false);
        driver.bulk(k);
      } else if (time < HOP + PUSH) {
        driver.position.copy(behind);
        driver.rotation.set(0.18, 0, 0);
        // A step every 1.7 m, but not faster than four a second.
        foot.stride += Math.min(kart.speed / 1.7, 4) * Math.PI * 2 * dt;
        foot.pace = 1;
        driver.pose(dt, foot, null, false);
        driver.bulk(1 + Math.sin(world.clock * 9) * 0.05);
        grabRear();
      } else {
        const k = MathUtils.smoothstep((time - HOP - PUSH) / BACK, 0, 1);
        driver.position.lerpVectors(behind, seat, k);
        driver.position.y += Math.sin(Math.PI * k) * 0.55;
        driver.rotation.set(0, 0, 0);
        foot.pace = 0;
        driver.pose(dt, foot, null, false);
        driver.bulk(1 - k);
      }
    };

    const finish = () => {
      rig.customPose = null;
      driver.bulk(0);
      driver.rotation.set(0, 0, 0);
    };

    return {
      busyHands: true,
      get remaining() {
        if (time < HOP) return 1;
        return 1 - MathUtils.clamp((time - HOP) / PUSH, 0, 1);
      },
      update(dt) {
        time += dt;
        if (!pushing && time >= HOP) {
          pushing = true;
          owner.kart.addBoost(1.35, PUSH);
          owner.kart.slickProof = Math.max(owner.kart.slickProof, PUSH);
        }
        if (time >= HOP + PUSH + BACK) {
          finish();
          return false;
        }
        return true;
      },
      cancel() {
        finish();
        time = HOP + PUSH + BACK;
      },
    };
  },
};
