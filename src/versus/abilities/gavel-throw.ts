import { gavelMesh } from '../weapons/art';
import { Projectile } from '../weapons/projectiles';
import type { AbilityDef } from './ability';

const DURATION = 0.8;
const RELEASE = 0.3;
export const GAVEL_LINE = 'V mene Slovenskej republiky, stoj!';

/** Paťo calls out and throws his mallet; it steers itself to the rival ahead and stops them for a moment. */
export const gavelThrow: AbilityDef = {
  id: 'gavel-throw',
  name: 'Kladivko',
  icon: 'ab-gavel',
  description: 'Hodí kladivko, ktoré si samo nájde súpera pred ním a na chvíľu ho zastaví.',
  cooldown: 10,
  start(owner, world) {
    let time = 0;
    let thrown = false;
    owner.throwAnimation();
    world.say(owner, GAVEL_LINE, 2.6);
    return {
      get remaining() {
        return 1 - Math.min(1, time / DURATION);
      },
      update(dt) {
        time += dt;
        if (!thrown && time >= RELEASE) {
          thrown = true;
          const kart = owner.kart;
          world.spawn(
            new Projectile({
              owner,
              world,
              mesh: gavelMesh(),
              at: kart.at + kart.sign * 1.3,
              lane: kart.lane,
              height: kart.height + 1.3,
              speed: kart.speed + 24,
              range: 170,
              radius: 0.3,
              stun: 1.8,
              homing: 9,
              spin: 14,
              tumble: true,
              hitSound: 'shatter',
            }),
          );
          world.sound('throw', owner);
        }
        return time < DURATION;
      },
      cancel() {
        time = DURATION;
      },
    };
  },
};
