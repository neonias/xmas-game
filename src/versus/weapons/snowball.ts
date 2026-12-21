import { snowballMesh } from './art';
import { Projectile } from './projectiles';
import type { WeaponDef } from './weapon';

/** The basic weapon every driver has: a snowball thrown straight ahead. */
export const snowball: WeaponDef = {
  id: 'snowball',
  name: 'Snehová guľa',
  icon: 'wp-snowball',
  tier: 'basic',
  cooldown: 6,
  fire(owner, world) {
    const kart = owner.kart;
    world.spawn(
      new Projectile({
        owner,
        world,
        mesh: snowballMesh(),
        at: kart.at + kart.sign * 1.2,
        lane: kart.lane,
        height: kart.height + 1.05,
        speed: kart.speed + 25,
        range: 80,
        radius: 0.17,
        stun: 1.2,
        spin: 9,
      }),
    );
    owner.throwAnimation();
    world.sound('throw', owner);
    return true;
  },
};
