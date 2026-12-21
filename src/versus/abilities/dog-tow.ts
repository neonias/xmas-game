import { CylinderGeometry, MathUtils, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { sidecar } from '../../art';
import { createDog, dogFor } from '../../dogs';
import type { AbilityDef } from './ability';

const ARRIVE = 0.9;
const TOW = 5;
const LEAVE = 1;
const DOG_SCALE = 2.3;
const up = new Vector3(0, 1, 0);

/** The driver whistles; their dog (Ela for Mato, Penny for Luky, Raya for the rest) dashes in, catches the rope and pulls him faster for five seconds. */
export const dogTow: AbilityDef = {
  id: 'dog-tow',
  name: 'Pes na lane',
  icon: 'ab-dog-tow',
  description: 'Zapíska, pribehne pes a 5 sekúnd ho ťahá na lane rýchlejšie.',
  cooldown: 11,
  start(owner, world) {
    const rig = owner.rig;
    const { dog, dogPose, setDog } = sidecar(new Vector3(), new Vector3());
    setDog(createDog(dogFor(owner.driverId), world.cartoon));
    dog.removeFromParent();
    dog.position.set(0, 0, 0);
    dog.scale.setScalar(DOG_SCALE);
    dog.traverse((node) => {
      if (node instanceof Mesh) node.castShadow = true;
    });
    rig.group.add(dog);
    const rope = new Mesh(
      new CylinderGeometry(0.018, 0.018, 1, 6),
      new MeshStandardMaterial({ color: 0xc9a66b, roughness: 0.9 }),
    );
    rope.visible = false;
    rig.group.add(rope);
    const side = Math.random() < 0.5 ? -1 : 1;
    const from = new Vector3(side * 5, 0, 7);
    const lead = new Vector3(0, 0, 3.8);
    let time = 0;
    let towing = false;
    world.sound('whistle', owner);

    const placeRope = () => {
      const hand = rig.driverToGroup(rig.driver.handPosition('right'));
      const collar = dog.localToWorld(new Vector3(0, 0.3, 0.05));
      rig.group.worldToLocal(collar);
      const span = collar.clone().sub(hand);
      rope.position.copy(hand).addScaledVector(span, 0.5);
      rope.quaternion.setFromUnitVectors(up, span.clone().normalize());
      rope.scale.set(1, span.length(), 1);
    };

    // The racer's own throw animation comes back once the dog has gone.
    const restoreThrow = rig.afterPose;
    rig.afterPose = (dt) => {
      restoreThrow?.(dt);
      if (!towing) return;
      rig.driver.updateMatrixWorld(true);
      rig.driver.reach('right', new Vector3(-0.15, 1.15, 0.62), new Vector3(0, 0, 1));
    };

    const finish = () => {
      dog.removeFromParent();
      rope.removeFromParent();
      rig.afterPose = restoreThrow;
    };

    return {
      get remaining() {
        if (time < ARRIVE) return 1;
        return 1 - MathUtils.clamp((time - ARRIVE) / TOW, 0, 1);
      },
      update(dt) {
        time += dt;
        const clock = world.clock;
        if (time < ARRIVE) {
          const t = MathUtils.smoothstep(time / ARRIVE, 0, 1);
          dog.position.lerpVectors(from, lead, t);
          dog.rotation.y = Math.atan2(lead.x - from.x, lead.z - from.z) * (1 - t);
          dogPose(clock, 1, 0, 1);
        } else if (time < ARRIVE + TOW) {
          if (!towing) {
            towing = true;
            owner.kart.addBoost(1.35, TOW);
            world.sound('bark', owner);
          }
          dog.position.copy(lead);
          dog.position.x = Math.sin(clock * 3) * 0.12;
          dog.position.y = Math.abs(Math.sin(clock * 11)) * 0.06;
          dog.rotation.y = 0;
          dogPose(clock, 1, 0, 1);
          rope.visible = true;
          placeRope();
        } else if (time < ARRIVE + TOW + LEAVE) {
          towing = false;
          rope.visible = false;
          rig.afterPose = restoreThrow;
          const t = (time - ARRIVE - TOW) / LEAVE;
          const away = new Vector3(-side * 6, 0, 9);
          dog.position.lerpVectors(lead, away, t);
          dog.rotation.y = Math.atan2(away.x - lead.x, away.z - lead.z);
          dogPose(clock, 1, 0, 1);
        } else {
          finish();
          return false;
        }
        return true;
      },
      cancel() {
        finish();
        time = ARRIVE + TOW + LEAVE;
      },
    };
  },
};
