import { plateMesh, shardsMesh } from '../weapons/art';
import { Projectile, Trap } from '../weapons/projectiles';
import type { AbilityDef } from './ability';

const DURATION = 0.9;
const RELEASE = 0.32;

/** Zdenka throws three plates in an arc ahead; where they land, the shards slow rivals a little. */
export const dishThrow: AbilityDef = {
  id: 'dish-throw',
  name: 'Hádže riad',
  icon: 'ab-dishes',
  description: 'Hodí tri taniere dopredu. Zásah súpera spomalí, črepy na ceste tiež.',
  cooldown: 9,
  start(owner, world) {
    let time = 0;
    let thrown = false;
    owner.throwAnimation();
    const throwPlates = () => {
      const kart = owner.kart;
      for (const offset of [-0.9, 0, 0.9]) {
        world.spawn(
          new Projectile({
            owner,
            world,
            mesh: plateMesh(),
            at: kart.at + kart.sign * 1,
            lane: kart.clampLane(kart.at, kart.lane + offset * kart.sign),
            height: kart.height + 1.4,
            speed: kart.speed + 15 + Math.abs(offset) * 2,
            rise: 3.4,
            gravity: 9.8,
            range: 120,
            radius: 0.2,
            stun: 1.5,
            spin: 16,
            hitSound: 'shatter',
            onLand(at, lane) {
              world.sound('shatter');
              world.spawn(
                new Trap({
                  owner,
                  world,
                  mesh: shardsMesh(),
                  at,
                  lane,
                  life: 3,
                  halfWidth: 0.8,
                  halfLength: 0.7,
                  trigger(target) {
                    return target.hit(0.5, owner);
                  },
                }),
              );
            },
          }),
        );
      }
      world.sound('throw', owner);
    };
    return {
      get remaining() {
        return 1 - Math.min(1, time / DURATION);
      },
      update(dt) {
        time += dt;
        if (!thrown && time >= RELEASE) {
          thrown = true;
          throwPlates();
        }
        return time < DURATION;
      },
      cancel() {
        time = DURATION;
      },
    };
  },
};
