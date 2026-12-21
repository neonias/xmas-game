import type { BoxWeaponId } from '../profiles';
import { homingMesh } from './art';
import { Projectile } from './projectiles';
import type { WeaponDef } from './weapon';

/** The big snowball from a weapon box: it steers itself towards the rival ahead. */
export const homing: WeaponDef = {
  id: 'homing',
  name: 'Navádzaná guľa',
  icon: 'wp-homing',
  tier: 'box',
  charges: 1,
  fire(owner, world) {
    const kart = owner.kart;
    world.spawn(
      new Projectile({
        owner,
        world,
        mesh: homingMesh(),
        at: kart.at + kart.sign * 1.4,
        lane: kart.lane,
        height: kart.height + 1.1,
        speed: kart.speed + 22,
        range: 160,
        radius: 0.3,
        stun: 2,
        homing: 7,
        spin: 6,
      }),
    );
    owner.throwAnimation();
    world.sound('throw', owner);
    return true;
  },
};

/** Three seconds of free, full nitro; hits and slicks bounce off meanwhile. */
export const megaNitro: WeaponDef = {
  id: 'mega-nitro',
  name: 'Mega nitro',
  icon: 'wp-nitro',
  tier: 'box',
  charges: 1,
  fire(owner, world) {
    owner.kart.addBoost(1.12, 3, true);
    owner.kart.setImmune(3);
    world.sound('boost', owner);
    world.screen(owner, 'flash', 0.4);
    return true;
  },
};

export const boxWeapons: Record<BoxWeaponId, WeaponDef> = { homing, 'mega-nitro': megaNitro };
export const boxWeaponIds = Object.keys(boxWeapons) as BoxWeaponId[];
