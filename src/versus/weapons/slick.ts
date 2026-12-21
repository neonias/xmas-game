import type { Object3D } from 'three';
import type { SlickKind } from '../profiles';
import { slickMesh } from './art';
import { Trap } from './projectiles';
import type { WeaponDef } from './weapon';

const looks: Record<SlickKind, { name: string; icon: string }> = {
  oil: { name: 'Olejová škvrna', icon: 'sl-oil' },
  dust: { name: 'Kopa prachu', icon: 'sl-dust' },
  rainbow: { name: 'Dúhová mláka', icon: 'sl-rainbow' },
};

/** The trap a vehicle drops behind it. Every kind makes a rival slide; dust also clouds their view. */
export function slickWeapon(kind: SlickKind): WeaponDef {
  return {
    id: `slick-${kind}`,
    name: looks[kind].name,
    icon: looks[kind].icon,
    tier: 'slick',
    cooldown: 10,
    fire(owner, world) {
      const kart = owner.kart;
      if (kart.airborne) return false;
      const mesh = slickMesh(kind);
      const sparkles = mesh.children.filter((child): child is Object3D => child.name === 'sparkle');
      world.spawn(
        new Trap({
          owner,
          world,
          mesh,
          at: kart.at - kart.sign * 2.6,
          lane: kart.lane,
          life: 20,
          halfWidth: kind === 'dust' ? 0.95 : 1.05,
          halfLength: 0.9,
          trigger(target) {
            const push = Math.sign(target.kart.lane - kart.lane || (Math.random() - 0.5)) || 1;
            if (!target.kart.applySlick(push)) return false;
            target.slicked++;
            world.sound(kind === 'dust' ? 'splat' : 'splat', target);
            if (kind === 'dust') world.screen(target, 'dust', 1.8);
            if (kind === 'rainbow') world.screen(target, 'rainbow', 1.2);
            if (kind === 'oil') world.announce('oil');
            return true;
          },
          animate(time) {
            for (const [i, star] of sparkles.entries()) {
              star.position.y = 0.25 + Math.abs(Math.sin(time * 3 + i)) * 0.35;
              star.rotation.y = time * 4 + i;
            }
          },
        }),
      );
      world.sound('splat', owner);
      return true;
    },
  };
}
